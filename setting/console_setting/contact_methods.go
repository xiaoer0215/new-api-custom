package console_setting

import (
	"fmt"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"unicode"

	"github.com/QuantumNous/new-api/common"
)

const ContactMethodsOptionKey = "console_setting.contact_methods"

type ContactMethod struct {
	Kind      string `json:"kind"`
	Enabled   *bool  `json:"enabled"`
	Address   string `json:"address"`
	Image     string `json:"image"`
	Title     string `json:"title"`
	TitleZh   string `json:"title_zh"`
	Caption   string `json:"caption"`
	CaptionZh string `json:"caption_zh"`
}

const telegramURL = `(?i:(?:https?://)?(?:t\.me|telegram\.me)/)`
const telegramName = `[a-zA-Z][a-zA-Z0-9_]{3,31}`

var (
	telegramContact = regexp.MustCompile(`^(?:@` + telegramName + `|` + telegramURL + telegramName + `/?)$`)
	telegramInvite  = regexp.MustCompile(`^` + telegramURL + `(?:\+|(?i:joinchat)/)[a-zA-Z0-9_-]+/?$`)
	contactEmail    = regexp.MustCompile(`(?i)^[^\s@/?#&:]+@[a-z0-9.-]+\.[a-z]{2,}$`)
	embeddedQR      = regexp.MustCompile(`(?i)^data:image/(?:png|jpeg|gif|webp|svg\+xml|avif);base64,[a-z0-9+/]+=*\z`)
)

func validContactImage(image string) bool {
	if strings.HasPrefix(image, "data:") {
		return embeddedQR.MatchString(image)
	}
	if strings.Contains(image, "\\") || strings.IndexFunc(image, unicode.IsControl) != -1 {
		return false
	}
	u, err := url.Parse(image)
	if err != nil || u.User != nil || strings.HasPrefix(image, "//") {
		return false
	}
	if u.Scheme == "" {
		return u.Path != "" && u.Path != "/"
	}
	return (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != ""
}

// Empty configuration means the site still uses its original two contact cards.
// A configured but invalid value fails closed instead of reviving those cards.
func PublicContactMethods(value string) []ContactMethod {
	if value == "" {
		return nil
	}
	enabled, err := publicContactMethods(value)
	if err != nil {
		return []ContactMethod{}
	}
	return enabled
}

func publicContactMethods(value string) ([]ContactMethod, error) {
	var methods []ContactMethod
	if err := common.UnmarshalJsonStr(value, &methods); err != nil || methods == nil {
		return nil, fmt.Errorf("联系方式必须是 JSON 数组")
	}
	enabled := make([]ContactMethod, 0, 2)
	seen := make(map[string]bool, len(methods))
	for _, m := range methods {
		switch m.Kind {
		case "telegram_group", "telegram_personal", "email", "ticket", "legacy_primary", "legacy_secondary":
		default:
			return nil, fmt.Errorf("未知的联系方式类型 %q", m.Kind)
		}
		if seen[m.Kind] || m.Enabled == nil {
			return nil, fmt.Errorf("联系方式 %s 类型重复或缺少启用状态", m.Kind)
		}
		seen[m.Kind] = true
		if !*m.Enabled {
			continue
		}
		if len(enabled) == 2 {
			return nil, fmt.Errorf("最多只能启用两种联系方式")
		}
		m.Image = strings.TrimSpace(m.Image)
		m.Address = strings.TrimSpace(m.Address)
		if m.Image != "" && !validContactImage(m.Image) {
			return nil, fmt.Errorf("联系方式 %s 的图片地址无效", m.Kind)
		}
		switch m.Kind {
		case "telegram_group", "telegram_personal", "email":
			if m.Address == "" {
				if m.Image == "" {
					return nil, fmt.Errorf("联系方式 %s 需要填写地址或提供二维码", m.Kind)
				}
			} else if m.Kind == "email" {
				email := m.Address
				if len(email) >= len("mailto:") && strings.EqualFold(email[:len("mailto:")], "mailto:") {
					email = email[len("mailto:"):]
				}
				addr, err := mail.ParseAddress(email)
				if err != nil || addr.Address != email || !contactEmail.MatchString(email) {
					return nil, fmt.Errorf("邮箱地址格式不正确")
				}
				m.Address = email
			} else if !telegramContact.MatchString(m.Address) && !(m.Kind == "telegram_group" && telegramInvite.MatchString(m.Address)) {
				return nil, fmt.Errorf("Telegram 地址格式不正确")
			}
		case "ticket":
			if m.Address != "" && m.Address != "/ticket" {
				return nil, fmt.Errorf("工单入口固定为 /ticket")
			}
			m.Address = "/ticket"
		}
		enabled = append(enabled, m)
	}
	return enabled, nil
}
