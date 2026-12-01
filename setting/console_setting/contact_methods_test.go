package console_setting

import "testing"

func TestValidateContactMethods(t *testing.T) {
	for _, tc := range []struct {
		name, input string
		valid       bool
	}{
		{"empty array", `[]`, true},
		{"group invitation and personal username", `[{"kind":"telegram_group","enabled":true,"address":"https://t.me/+abc_X-1"},{"kind":"telegram_personal","enabled":true,"address":"@support_desk"}]`, true},
		{"scheme-less telegram url", `[{"kind":"telegram_personal","enabled":true,"address":"t.me/support_desk"}]`, true},
		{"alternate telegram domain", `[{"kind":"telegram_personal","enabled":true,"address":"https://telegram.me/support_desk"}]`, true},
		{"invalid handle suffix", `[{"kind":"telegram_personal","enabled":true,"address":"@support_desk/"}]`, false},
		{"mailto", `[{"kind":"email","enabled":true,"address":"mailto:desk@example.org"}]`, true},
		{"mail header separators", `[{"kind":"email","enabled":true,"address":"support?x@example.org"}]`, false},
		{"legacy embedded qr", `[{"kind":"legacy_primary","enabled":true,"image":"data:image/png;base64,aGVsbG8="}]`, true},
		{"group joinchat link", `[{"kind":"telegram_group","enabled":true,"address":"https://t.me/joinchat/aB-9"}]`, true},
		{"qr only with disabled drafts", `[{"kind":"email","enabled":true,"image":"/uploads/contact/qr.png?v=1"},{"kind":"telegram_personal","enabled":true,"image":"https://example.org/qr.png"},{"kind":"telegram_group","enabled":false,"address":"unfinished"}]`, true},
		{"mail and tickets", `[{"kind":"email","enabled":true,"address":"office+support@example.org"},{"kind":"ticket","enabled":true,"address":"/ticket"}]`, true},
		{"ticket with implicit route", `[{"kind":"ticket","enabled":true}]`, true},
		{"legacy caption only", `[{"kind":"legacy_secondary","enabled":true,"caption_zh":"旧联络说明"}]`, true},
		{"duplicate disabled kind", `[{"kind":"email","enabled":false},{"kind":"email","enabled":false}]`, false},
		{"three enabled", `[{"kind":"ticket","enabled":true},{"kind":"email","enabled":true,"address":"a@example.org"},{"kind":"telegram_group","enabled":true,"address":"@groups"}]`, false},
		{"bad address even with qr", `[{"kind":"email","enabled":true,"address":"not-an-email","image":"/qr.png"}]`, false},
		{"email display name", `[{"kind":"email","enabled":true,"address":"Support <office@example.org>"}]`, false},
		{"empty active contact", `[{"kind":"telegram_personal","enabled":true}]`, false},
		{"telegram other domain", `[{"kind":"telegram_group","enabled":true,"address":"https://t.me.example.org/groups"}]`, false},
		{"personal invitation", `[{"kind":"telegram_personal","enabled":true,"address":"https://t.me/+abc123"}]`, false},
		{"ticket external link", `[{"kind":"ticket","enabled":true,"address":"https://example.org/"}]`, false},
		{"bad qr", `[{"kind":"email","enabled":true,"image":"javascript:invalid"}]`, false},
		{"unknown kind", `[{"kind":"other","enabled":false}]`, false},
		{"missing enabled", `[{"kind":"email"}]`, false},
		{"wrong enabled type", `[{"kind":"email","enabled":"false"}]`, false},
		{"not an array", `null`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateConsoleSettings(tc.input, "ContactMethods")
			if (err == nil) != tc.valid {
				t.Fatalf("valid = %v, err = %v", tc.valid, err)
			}
		})
	}
}
