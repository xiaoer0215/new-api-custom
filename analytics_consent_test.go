package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestAnalyticsWaitForCookieConsent(t *testing.T) {
	original := indexPage
	t.Cleanup(func() { indexPage = original })
	t.Setenv("UMAMI_WEBSITE_ID", "test-site")
	t.Setenv("UMAMI_SCRIPT_URL", "https://analytics.example.test/script.js")
	t.Setenv("GOOGLE_ANALYTICS_ID", "G-TEST")
	indexPage = []byte("<!--umami-->\n<!--Google Analytics-->\n")
	InjectUmamiAnalytics()
	InjectGoogleAnalytics()
	html := string(indexPage)
	assert.Contains(t, html, `data-src="https://analytics.example.test/script.js"`)
	assert.Contains(t, html, `data-src="https://www.googletagmanager.com/gtag/js?id=G-TEST"`)
	assert.Contains(t, html, `type="text/plain" data-cookie-consent="analytics"`)
	assert.NotContains(t, html, ` src=`)
	assert.NotContains(t, html, `<script>`)
}
