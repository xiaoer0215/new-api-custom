package console_setting

import "github.com/QuantumNous/new-api/setting/config"

type ConsoleSetting struct {
	ApiInfo                           string `json:"api_info"`
	ApiEndpoints                      string `json:"api_endpoints"`
	UptimeKumaGroups                  string `json:"uptime_kuma_groups"`
	StatusBoardGroups                 string `json:"status_board_groups"`
	StatusBoardShowOverallSuccessRate bool   `json:"status_board_show_overall_success_rate"`
	Announcements                     string `json:"announcements"`
	AnnouncementsEn                   string `json:"announcements_en"`
	AnnouncementsZhTw                 string `json:"announcements_zh_tw"`
	TopNoticeItems                    string `json:"top_notice_items"`
	TopNoticeRotationSec              int    `json:"top_notice_rotation_seconds"`
	FAQ                               string `json:"faq"`
	ContactMethods                    string `json:"contact_methods"`
	ContactEnabled                    bool   `json:"contact_enabled"`
	ContactImage                      string `json:"contact_image"`
	ContactTitle                      string `json:"contact_title"`
	ContactTitleZhTw                  string `json:"contact_title_zh_tw"`
	ContactCaption                    string `json:"contact_caption"`
	ContactCaptionZhTw                string `json:"contact_caption_zh_tw"`
	ContactImage2                     string `json:"contact_image2"`
	ContactTitle2                     string `json:"contact_title2"`
	Contact2TitleZhTw                 string `json:"contact2_title_zh_tw"`
	ContactCaption2                   string `json:"contact_caption2"`
	Contact2CaptionZhTw               string `json:"contact2_caption_zh_tw"`
	Contact2Enabled                   bool   `json:"contact2_enabled"`
	ApiInfoEnabled                    bool   `json:"api_info_enabled"`
	UptimeKumaEnabled                 bool   `json:"uptime_kuma_enabled"`
	AnnouncementsEnabled              bool   `json:"announcements_enabled"`
	FAQEnabled                        bool   `json:"faq_enabled"`
	TopNoticeEnabled                  bool   `json:"top_notice_enabled"`
}

var defaultConsoleSetting = ConsoleSetting{
	ApiInfo:                           "",
	ApiEndpoints:                      "",
	UptimeKumaGroups:                  "",
	StatusBoardGroups:                 "[]",
	StatusBoardShowOverallSuccessRate: true,
	Announcements:                     "",
	AnnouncementsEn:                   "",
	AnnouncementsZhTw:                 "",
	TopNoticeItems:                    "",
	TopNoticeRotationSec:              4,
	FAQ:                               "",
	ContactEnabled:                    false,
	Contact2Enabled:                   false,
	ApiInfoEnabled:                    true,
	UptimeKumaEnabled:                 true,
	AnnouncementsEnabled:              true,
	FAQEnabled:                        true,
	TopNoticeEnabled:                  false,
}

var consoleSetting = defaultConsoleSetting

func init() {
	config.GlobalConfig.Register("console_setting", &consoleSetting)
}

func GetConsoleSetting() *ConsoleSetting {
	return &consoleSetting
}
