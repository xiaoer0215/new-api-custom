package common

import (
	"errors"
	"fmt"
	"strings"
	"sync"

	"github.com/shopspring/decimal"
)

var topupGroupRatio = map[string]float64{
	"default": 1,
	"vip":     1,
	"svip":    1,
}
var topupGroupRatioMutex sync.RWMutex

func TopupGroupRatio2JSONString() string {
	topupGroupRatioMutex.RLock()
	defer topupGroupRatioMutex.RUnlock()
	jsonBytes, err := Marshal(topupGroupRatio)
	if err != nil {
		SysError(LogText("error marshalling topup group ratio: %s", err.Error()))
	}
	return string(jsonBytes)
}

func UpdateTopupGroupRatioByJSONString(jsonStr string) error {
	topupGroupRatioMutex.Lock()
	defer topupGroupRatioMutex.Unlock()
	topupGroupRatio = make(map[string]float64)
	return UnmarshalJsonStr(jsonStr, &topupGroupRatio)
}

func GetTopupGroupRatio(name string) float64 {
	topupGroupRatioMutex.RLock()
	defer topupGroupRatioMutex.RUnlock()
	ratio, ok := topupGroupRatio[name]
	if !ok {
		SysError(LogText("topup group ratio not found: %s", name))
		return 1
	}
	return ratio
}

// ScaleQuotaByTopupGroupPayRatio preserves the monetary value of wallet quota
// when a user changes group. Top-up prices are amount * group ratio, so the
// equivalent quota is scaled by the old ratio divided by the new ratio.
func ScaleQuotaByTopupGroupPayRatio(quota int, fromGroup string, toGroup string) (int, error) {
	scaledAmount, err := ScaleAmountByTopupGroupPayRatio(int64(quota), fromGroup, toGroup)
	if err != nil {
		return 0, err
	}
	return int(scaledAmount), nil
}

// ScaleAmountByTopupGroupPayRatio converts a stored top-up amount between
// groups while preserving its monetary value. Top-up prices are amount *
// group ratio, so the equivalent amount is old amount * old ratio / new ratio.
func ScaleAmountByTopupGroupPayRatio(amount int64, fromGroup string, toGroup string) (int64, error) {
	if amount < 0 {
		return 0, errors.New("wallet quota cannot be negative")
	}
	if amount > MaxWalletQuota {
		return 0, fmt.Errorf("wallet quota exceeds %d", MaxWalletQuota)
	}
	fromGroup = strings.TrimSpace(fromGroup)
	toGroup = strings.TrimSpace(toGroup)
	if fromGroup == "" {
		fromGroup = "default"
	}
	if toGroup == "" {
		toGroup = "default"
	}
	if amount == 0 || fromGroup == toGroup {
		return amount, nil
	}
	fromRatio := GetTopupGroupRatio(fromGroup)
	toRatio := GetTopupGroupRatio(toGroup)
	if fromRatio <= 0 || toRatio <= 0 {
		return 0, errors.New("invalid top-up group ratio")
	}
	scaled := decimal.NewFromInt(amount).
		Mul(decimal.NewFromFloat(fromRatio)).
		Div(decimal.NewFromFloat(toRatio)).
		Round(0)
	quota, err := WalletQuotaFromDecimalStrict(scaled)
	if err != nil {
		return 0, err
	}
	return int64(quota), nil
}
