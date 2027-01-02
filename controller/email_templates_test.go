package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPreviewEmailTemplateRendersSubmittedDraft(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousFavicon, previousLogo, previousName := common.Favicon, common.Logo, common.SystemName
	common.Favicon, common.Logo = "/uploads/favicon/site.png", "/uploads/logo/full-logo.png"
	common.SystemName = "Configured Site Name"
	t.Cleanup(func() { common.Favicon, common.Logo, common.SystemName = previousFavicon, previousLogo, previousName })
	defaults := common.DefaultEmailTemplates()
	var item common.EmailTemplate
	for _, candidate := range defaults {
		if candidate.Event == common.EmailTemplateVerification && candidate.Language == "en" {
			item = candidate
			break
		}
	}
	require.NotEmpty(t, item.HTML)
	item.Subject = "Preview for {{.SystemName}}"

	body, err := common.Marshal(item)
	require.NoError(t, err)
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodPost, "https://site.example.com/api/option/email-templates/preview", bytes.NewReader(body))
	c.Request.Header.Set("X-Forwarded-Proto", "https")
	PreviewEmailTemplate(c)

	var result struct {
		Success bool `json:"success"`
		Data    struct {
			Subject string `json:"subject"`
			HTML    string `json:"html"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
	assert.True(t, result.Success)
	assert.Equal(t, "Preview for Configured Site Name", result.Data.Subject)
	assert.Contains(t, result.Data.HTML, "482916")
	assert.Contains(t, result.Data.HTML, "https://site.example.com/uploads/favicon/site.png")
	assert.NotContains(t, result.Data.HTML, "/uploads/logo/full-logo.png")
}

func TestPreviewEmailTemplateRejectsMissingRequiredVariable(t *testing.T) {
	gin.SetMode(gin.TestMode)
	item := common.DefaultEmailTemplates()[0]
	item.HTML = "<p>code removed</p>"
	body, err := common.Marshal(item)
	require.NoError(t, err)
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/option/email-templates/preview", bytes.NewReader(body))
	PreviewEmailTemplate(c)

	assert.Contains(t, response.Body.String(), `"success":false`)
}
