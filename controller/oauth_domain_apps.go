package controller

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

type oauthDomainAppsRequest struct {
	Apps []system_setting.OAuthDomainApp `json:"apps"`
}

func oauthDomainAppsOptionKey(provider string) string {
	switch provider {
	case "google":
		return "google.domain_apps"
	case "discord":
		return "discord.domain_apps"
	case "linuxdo":
		return "LinuxDOOAuthDomainApps"
	case "github":
		return system_setting.GitHubOAuthDomainAppsOptionKey
	default:
		return ""
	}
}

func GetOAuthDomainApps(c *gin.Context) {
	provider := strings.ToLower(c.Param("provider"))
	key := oauthDomainAppsOptionKey(provider)
	if key == "" {
		common.ApiErrorMsg(c, "Unsupported OAuth provider")
		return
	}
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[key]
	common.OptionMapRWMutex.RUnlock()
	apps := make([]system_setting.OAuthDomainApp, 0)
	if provider == "google" {
		var domains []string
		if common.UnmarshalJsonStr(raw, &domains) == nil {
			for _, domain := range domains {
				apps = append(apps, system_setting.OAuthDomainApp{Domain: domain})
			}
		}
	} else {
		_ = common.UnmarshalJsonStr(raw, &apps)
	}
	for i := range apps {
		apps[i].Domain = system_setting.NormalizeOAuthHost(apps[i].Domain)
		apps[i].ClientId = strings.TrimSpace(apps[i].ClientId)
		apps[i].ClientSecret = ""
	}
	common.ApiSuccess(c, apps)
}

func UpdateOAuthDomainApps(c *gin.Context) {
	provider := strings.ToLower(c.Param("provider"))
	key := oauthDomainAppsOptionKey(provider)
	if key == "" {
		common.ApiErrorMsg(c, "Unsupported OAuth provider")
		return
	}
	var request oauthDomainAppsRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorMsg(c, "Invalid OAuth domain configuration")
		return
	}
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[key]
	common.OptionMapRWMutex.RUnlock()
	var existing []system_setting.OAuthDomainApp
	if provider == "google" {
		var domains []string
		if common.UnmarshalJsonStr(raw, &domains) == nil {
			for _, domain := range domains {
				existing = append(existing, system_setting.OAuthDomainApp{Domain: domain})
			}
		}
	} else {
		_ = common.UnmarshalJsonStr(raw, &existing)
	}
	oldSecrets := make(map[string]string)
	for _, app := range existing {
		oldSecrets[system_setting.NormalizeOAuthHost(app.Domain)] = app.ClientSecret
	}
	seen := make(map[string]struct{})
	apps := make([]system_setting.OAuthDomainApp, 0, len(request.Apps))
	for _, app := range request.Apps {
		app.Domain = system_setting.NormalizeOAuthHost(app.Domain)
		app.ClientId = strings.TrimSpace(app.ClientId)
		app.ClientSecret = strings.TrimSpace(app.ClientSecret)
		if app.Domain == "" {
			common.ApiErrorMsg(c, "Each OAuth domain requires a domain")
			return
		}
		if _, exists := seen[app.Domain]; exists {
			common.ApiErrorMsg(c, "Duplicate OAuth domain")
			return
		}
		seen[app.Domain] = struct{}{}
		if app.ClientSecret == "" {
			app.ClientSecret = oldSecrets[app.Domain]
		}
		apps = append(apps, app)
	}
	var value []byte
	var err error
	if provider == "google" {
		domains := make([]string, 0, len(apps))
		for _, app := range apps {
			domains = append(domains, app.Domain)
		}
		value, err = common.Marshal(domains)
	} else {
		value, err = common.Marshal(apps)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err = model.UpdateOption(key, string(value)); err != nil {
		common.ApiError(c, err)
		return
	}
	for i := range apps {
		apps[i].ClientSecret = ""
	}
	common.ApiSuccess(c, apps)
}
