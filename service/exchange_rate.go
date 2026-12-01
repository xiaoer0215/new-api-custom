package service

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const (
	defaultExchangeRateTimeout = 6 * time.Second
	exchangeRateCacheTTL       = 30 * time.Minute
)

var usdToCnyRateCache = struct {
	sync.Mutex
	value     float64
	updatedAt time.Time
	source    string
}{}

type exchangeRateOpenERResponse struct {
	Result string             `json:"result"`
	Rates  map[string]float64 `json:"rates"`
}

type exchangeRateFrankfurterResponse struct {
	Rates map[string]float64 `json:"rates"`
}

// GetRealtimeUSDToCNYRate returns the recent market reference rate
// "1 USD = X CNY". It caches successful results briefly and falls back to the
// stale cache when the upstream quote service is temporarily unavailable.
func GetRealtimeUSDToCNYRate(ctx context.Context) (float64, string, error) {
	usdToCnyRateCache.Lock()
	if usdToCnyRateCache.value > 0 && time.Since(usdToCnyRateCache.updatedAt) < exchangeRateCacheTTL {
		value := usdToCnyRateCache.value
		source := usdToCnyRateCache.source
		usdToCnyRateCache.Unlock()
		return value, source, nil
	}
	usdToCnyRateCache.Unlock()

	if ctx == nil {
		ctx = context.Background()
	}
	requestCtx, cancel := context.WithTimeout(ctx, defaultExchangeRateTimeout)
	defer cancel()

	rate, source, err := fetchUSDToCNYRate(requestCtx)
	if err == nil && rate > 0 {
		usdToCnyRateCache.Lock()
		usdToCnyRateCache.value = rate
		usdToCnyRateCache.updatedAt = time.Now()
		usdToCnyRateCache.source = source
		usdToCnyRateCache.Unlock()
		return rate, source, nil
	}

	usdToCnyRateCache.Lock()
	defer usdToCnyRateCache.Unlock()
	if usdToCnyRateCache.value > 0 {
		return usdToCnyRateCache.value, usdToCnyRateCache.source + "_stale", nil
	}
	if err != nil {
		return 0, "", err
	}
	return 0, "", fmt.Errorf("empty USD/CNY exchange rate")
}

func fetchUSDToCNYRate(ctx context.Context) (float64, string, error) {
	// Prefer Frankfurter (ECB reference rate). It is closer to the public
	// Google/Bing USD-CNY conversion shown to users; open.er-api is kept as a
	// fallback only because it can be slightly higher and would undercharge the
	// Waffo Pancake USD amount.
	if rate, err := fetchUSDToCNYRateFromFrankfurter(ctx); err == nil && rate > 0 {
		return rate, "frankfurter.app", nil
	}
	if rate, err := fetchUSDToCNYRateFromOpenER(ctx); err == nil && rate > 0 {
		return rate, "open.er-api.com", nil
	}
	return 0, "", fmt.Errorf("all USD/CNY quote providers failed")
}

func fetchUSDToCNYRateFromOpenER(ctx context.Context) (float64, error) {
	var payload exchangeRateOpenERResponse
	if err := getJSON(ctx, "https://open.er-api.com/v6/latest/USD", &payload); err != nil {
		return 0, err
	}
	rate := payload.Rates["CNY"]
	if rate <= 0 {
		return 0, fmt.Errorf("CNY rate missing")
	}
	return rate, nil
}

func fetchUSDToCNYRateFromFrankfurter(ctx context.Context) (float64, error) {
	var payload exchangeRateFrankfurterResponse
	if err := getJSON(ctx, "https://api.frankfurter.app/latest?from=USD&to=CNY", &payload); err != nil {
		return 0, err
	}
	rate := payload.Rates["CNY"]
	if rate <= 0 {
		return 0, fmt.Errorf("CNY rate missing")
	}
	return rate, nil
}

func getJSON(ctx context.Context, url string, target any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("status=%d", resp.StatusCode)
	}
	return common.DecodeJson(resp.Body, target)
}
