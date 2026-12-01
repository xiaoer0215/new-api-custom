package system_setting

import "github.com/QuantumNous/new-api/setting/config"

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
)

type GoogleSettings struct {
	Enabled      bool   `json:"enabled"`
	ClientId     string `json:"client_id"`
	ClientSecret string `json:"client_secret"`
	DomainApps   string `json:"domain_apps"`
}

var defaultGoogleSettings = GoogleSettings{}

func init() {
	config.GlobalConfig.Register("google", &defaultGoogleSettings)
}

func GetGoogleSettings() *GoogleSettings {
	return &defaultGoogleSettings
}

func GetGoogleOAuthCredentials(host string) (string, string) {
	settings := GetGoogleSettings()
	var domains []string
	if common.UnmarshalJsonStr(settings.DomainApps, &domains) == nil {
		normalizedHost := NormalizeOAuthHost(host)
		for _, domain := range domains {
			if NormalizeOAuthHost(domain) == normalizedHost {
				return settings.ClientId, settings.ClientSecret
			}
		}
	}
	return strings.TrimSpace(settings.ClientId), strings.TrimSpace(settings.ClientSecret)
}
