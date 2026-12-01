package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestAnnouncementOptionsValidateEveryLanguage(t *testing.T) {
	for _, key := range []string{"console_setting.announcements", "console_setting.announcements_en", "console_setting.announcements_zh_tw"} {
		t.Run(key, func(t *testing.T) {
			list, err := common.Marshal([]map[string]interface{}{{"content": strings.Repeat("x", 20001), "publishDate": "2026-11-17T12:00:00Z"}})
			require.NoError(t, err)
			body, err := common.Marshal(map[string]string{"key": key, "value": string(list)})
			require.NoError(t, err)
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(string(body)))
			UpdateOption(context)
			require.Equal(t, http.StatusOK, response.Code)
			var payload struct {
				Success bool   `json:"success"`
				Message string `json:"message"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
			require.False(t, payload.Success)
			require.Contains(t, payload.Message, "20000")
		})
	}
}
