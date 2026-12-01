package controller

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/setting/console_setting"

	"github.com/gin-gonic/gin"
)

func normalizeApiEndpointURL(raw string) string {
	return strings.TrimRight(strings.TrimSpace(raw), "/")
}

func getConfiguredApiEndpointURL(raw string) (string, bool) {
	wanted := normalizeApiEndpointURL(raw)
	if wanted == "" {
		return "", false
	}
	for _, item := range console_setting.GetApiEndpoints() {
		urlValue, ok := item["url"].(string)
		if !ok {
			continue
		}
		normalized := normalizeApiEndpointURL(urlValue)
		if normalized != "" && normalized == wanted {
			return normalized, true
		}
	}
	return "", false
}

func TestApiEndpoint(c *gin.Context) {
	endpoint, ok := getConfiguredApiEndpointURL(c.Query("url"))
	if !ok {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": "endpoint is not configured",
		})
		return
	}

	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": "invalid endpoint URL",
		})
		return
	}

	target := endpoint + "/api/status?_t=" + fmt.Sprint(time.Now().UnixMilli())
	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	req.Header.Set("User-Agent", "new-api-endpoint-tester/1.0")
	req.Header.Set("Accept", "application/json, text/plain, */*")

	client := &http.Client{Timeout: 12 * time.Second}
	startedAt := time.Now()
	resp, err := client.Do(req)
	latencyMs := time.Since(startedAt).Milliseconds()
	if latencyMs < 1 {
		latencyMs = 1
	}
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"success":    false,
			"message":    err.Error(),
			"latency_ms": latencyMs,
			"url":        endpoint,
		})
		return
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 2048))

	message := ""
	if resp.StatusCode < 200 || resp.StatusCode >= 400 {
		message = fmt.Sprintf("endpoint returned HTTP %d", resp.StatusCode)
	}
	c.JSON(http.StatusOK, gin.H{
		"success":     true,
		"message":     message,
		"latency_ms":  latencyMs,
		"status_code": resp.StatusCode,
		"url":         endpoint,
	})
}
