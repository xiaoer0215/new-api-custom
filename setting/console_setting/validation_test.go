package console_setting

import (
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
)

func TestValidateLongBilingualTopNotice(t *testing.T) {
	content := strings.Repeat("服务更新。", 100)
	encoded, err := common.Marshal([]map[string]string{{
		"content":   content,
		"contentZh": content,
		"contentEn": strings.Repeat("Service update.\n", 40),
		"startAt":   "2026-12-12T00:00:00Z",
	}})
	require.NoError(t, err)
	require.NoError(t, ValidateConsoleSettings(string(encoded), "TopNoticeItems"))
}

func TestValidateAnnouncementFormattedContent(t *testing.T) {
	for _, tc := range []struct {
		name      string
		field     string
		value     string
		wantError bool
	}{
		{"formatted body beyond legacy limit", "content", "## Release notes\n\n```json\n{\"model\":\"example\"}\n```\n" + strings.Repeat("更新", 500), false},
		{"body at limit", "content", strings.Repeat("文", 20000), false},
		{"body beyond limit", "content", strings.Repeat("文", 20001), true},
		{"details at limit", "extra", strings.Repeat("文", 10000), false},
		{"details beyond limit", "extra", strings.Repeat("文", 10001), true},
		{"title at limit", "title", strings.Repeat("文", 200), false},
		{"title beyond limit", "title", strings.Repeat("文", 201), true},
		{"summary at limit", "summary", strings.Repeat("文", 2000), false},
		{"summary beyond limit", "summary", strings.Repeat("文", 2001), true},
		{"internal action link", "href", "/wallet#billing", false},
		{"anchor action link", "href", "#models", false},
		{"external action link", "href", "https://example.com/docs", false},
		{"reject javascript action link", "href", "javascript:alert(1)", true},
		{"reject protocol relative action link", "href", "//example.com", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			item := map[string]interface{}{"content": "Announcement", "publishDate": "2026-11-17T12:00:00Z", "type": "default"}
			item[tc.field] = tc.value
			encoded, err := common.Marshal([]map[string]interface{}{item})
			require.NoError(t, err)
			err = ValidateConsoleSettings(string(encoded), "Announcements")
			if tc.wantError {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestValidateAnnouncementsAllowsMoreThan100Items(t *testing.T) {
	announcements := make([]map[string]interface{}, 101)
	publishDate := time.Now().UTC().Format(time.RFC3339)
	for i := range announcements {
		announcements[i] = map[string]interface{}{
			"content":     "announcement",
			"publishDate": publishDate,
			"type":        "default",
		}
	}

	encoded, err := common.Marshal(announcements)
	require.NoError(t, err)
	require.NoError(t, ValidateConsoleSettings(string(encoded), "Announcements"))
}
