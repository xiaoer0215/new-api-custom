package system_setting

import (
	"net"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const GitHubOAuthDomainAppsOptionKey = "GitHubOAuthDomainApps"

type GitHubOAuthDomainApp struct {
	Domain       string `json:"domain"`
	ClientId     string `json:"client_id"`
	ClientSecret string `json:"client_secret"`
}

type OAuthDomainApp struct {
	Domain       string `json:"domain"`
	ClientId     string `json:"client_id"`
	ClientSecret string `json:"client_secret"`
}

func NormalizeOAuthHost(raw string) string {
	value := strings.ToLower(strings.TrimSpace(raw))
	if value == "" {
		return ""
	}
	if strings.Contains(value, "://") {
		if parsed, err := url.Parse(value); err == nil {
			value = parsed.Host
		}
	}
	value = strings.Trim(strings.Split(value, "/")[0], " ")
	if host, _, err := net.SplitHostPort(value); err == nil {
		value = host
	}
	return strings.Trim(value, "[]")
}

func getOAuthDomainCredential(host, raw, clientID, clientSecret string) (string, string) {
	normalizedHost := NormalizeOAuthHost(host)
	var apps []OAuthDomainApp
	if normalizedHost == "" || common.UnmarshalJsonStr(raw, &apps) != nil {
		return clientID, clientSecret
	}
	for _, app := range apps {
		if NormalizeOAuthHost(app.Domain) != normalizedHost {
			continue
		}
		if strings.TrimSpace(app.ClientId) != "" {
			clientID = strings.TrimSpace(app.ClientId)
		}
		if strings.TrimSpace(app.ClientSecret) != "" {
			clientSecret = strings.TrimSpace(app.ClientSecret)
		}
		break
	}
	return clientID, clientSecret
}

func GetGitHubOAuthDomainApps() []GitHubOAuthDomainApp {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[GitHubOAuthDomainAppsOptionKey]
	common.OptionMapRWMutex.RUnlock()
	var apps []GitHubOAuthDomainApp
	if common.UnmarshalJsonStr(raw, &apps) != nil {
		return []GitHubOAuthDomainApp{}
	}
	result := make([]GitHubOAuthDomainApp, 0, len(apps))
	for _, app := range apps {
		app.Domain = NormalizeOAuthHost(app.Domain)
		app.ClientId = strings.TrimSpace(app.ClientId)
		app.ClientSecret = strings.TrimSpace(app.ClientSecret)
		if app.Domain != "" {
			result = append(result, app)
		}
	}
	return result
}

func GetGitHubOAuthCredentials(host string) (string, string) {
	for _, app := range GetGitHubOAuthDomainApps() {
		if app.Domain != NormalizeOAuthHost(host) {
			continue
		}
		if app.ClientId == "" {
			app.ClientId = common.GitHubClientId
		}
		if app.ClientSecret == "" {
			app.ClientSecret = common.GitHubClientSecret
		}
		return app.ClientId, app.ClientSecret
	}
	return common.GitHubClientId, common.GitHubClientSecret
}

func GetLinuxDOOAuthCredentials(host string) (string, string) {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap["LinuxDOOAuthDomainApps"]
	common.OptionMapRWMutex.RUnlock()
	return getOAuthDomainCredential(host, raw, common.LinuxDOClientId, common.LinuxDOClientSecret)
}
