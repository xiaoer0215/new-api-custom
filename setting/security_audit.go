package setting

import (
	"fmt"
	"math"
	"net/url"
	"slices"
	"strings"
)

const (
	RiskControlModule = "risk-control"
	PromptAuditModule = "prompt-audit"
)

var PromptAuditScanners = []string{"violent", "non_violent_illegal_acts", "sexual_content_or_sexual_acts", "pii", "suicide_and_self_harm", "unethical_acts", "politically_sensitive_topics", "copyright_violation", "jailbreak"}
var ModerationCategories = []string{"harassment", "harassment/threatening", "hate", "hate/threatening", "illicit", "illicit/violent", "self-harm", "self-harm/intent", "self-harm/instructions", "sexual", "sexual/minors", "violence", "violence/graphic"}

type AuditEndpoint struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	BaseURL         string `json:"base_url"`
	Model           string `json:"model"`
	Token           string `json:"token,omitempty"`
	TokenCiphertext string `json:"-"`
	ClearToken      bool   `json:"clear_token,omitempty"`
	HasToken        bool   `json:"has_token"`
	TokenStatus     string `json:"token_status"`
	Enabled         bool   `json:"enabled"`
	TimeoutMS       int    `json:"timeout_ms"`
	InputLimit      int    `json:"input_limit"`
	Proxy           string `json:"proxy"`
}

// Config uses New API group names rather than sub2api's numeric group IDs.
// Storage ciphertext is supplied separately by the service and never returned.
type SecurityAuditConfig struct {
	Enabled              bool               `json:"enabled"`
	Mode                 string             `json:"mode"`
	Engine               string             `json:"engine"`
	LatestTurnOnly       bool               `json:"blocking_latest_turn_only"`
	StorePassEvents      bool               `json:"store_pass_events"`
	AllGroups            bool               `json:"all_groups"`
	Groups               []string           `json:"groups"`
	AllowUserIDs         []int              `json:"allow_user_ids"`
	ModelFilter          string             `json:"model_filter"`
	Models               []string           `json:"models"`
	ModelGroups          []string           `json:"model_groups"`
	ViolationExtraAmount float64            `json:"violation_extra_amount"`
	WorkerCount          int                `json:"worker_count"`
	QueueCapacity        int                `json:"queue_capacity"`
	RetryCount           int                `json:"retry_count"`
	SampleRate           float64            `json:"sample_rate"`
	HitRetentionDays     int                `json:"hit_retention_days"`
	PassRetentionDays    int                `json:"pass_retention_days"`
	Scanners             []string           `json:"scanners"`
	Thresholds           map[string]float64 `json:"thresholds"`
	BlockedKeywords      []string           `json:"blocked_keywords"`
	KeywordMode          string             `json:"keyword_blocking_mode"`
	PreHashCheck         bool               `json:"pre_hash_check_enabled"`
	BlockStatus          int                `json:"block_status"`
	BlockMessage         string             `json:"block_message"`
	AutoBan              bool               `json:"auto_ban_enabled"`
	BanThreshold         int                `json:"ban_threshold"`
	ViolationWindowHours int                `json:"violation_window_hours"`
	EmailOnHit           bool               `json:"email_on_hit"`
	EmailAdminOnHit      bool               `json:"email_admin_on_hit"`
	ExcludeCyberBanCount bool               `json:"cyber_policy_exclude_from_ban_count"`
	Endpoints            []AuditEndpoint    `json:"endpoints"`
	Version              int                `json:"config_version"`
}

func DefaultSecurityAuditConfig(module string) SecurityAuditConfig {
	thresholds := make(map[string]float64, len(ModerationCategories))
	for _, category := range ModerationCategories {
		thresholds[category] = 0.5
	}
	return SecurityAuditConfig{Mode: "off", Engine: "openai", AllGroups: true, Groups: []string{}, AllowUserIDs: []int{}, ModelFilter: "all", Models: []string{}, ModelGroups: []string{}, WorkerCount: 4, QueueCapacity: 32768, RetryCount: 2, SampleRate: 1, HitRetentionDays: 30, PassRetentionDays: 7, Scanners: slices.Clone(PromptAuditScanners), Thresholds: thresholds, BlockedKeywords: []string{}, KeywordMode: "keyword_and_api", BlockStatus: 403, BlockMessage: "Request rejected by content moderation", BanThreshold: 3, ViolationWindowHours: 24, Endpoints: []AuditEndpoint{}, Version: 1}
}

func ValidateSecurityAuditConfig(module string, cfg SecurityAuditConfig) error {
	if module != RiskControlModule && module != PromptAuditModule {
		return fmt.Errorf("Unknown audit module")
	}
	modes := []string{"off", "observe", "pre_block"}
	if module == PromptAuditModule {
		modes = []string{"off", "async_audit", "blocking"}
	}
	if !slices.Contains(modes, cfg.Mode) {
		return fmt.Errorf("Invalid audit mode")
	}
	if !slices.Contains([]string{"openai", "typesafe", "chat"}, cfg.Engine) {
		return fmt.Errorf("Invalid moderation engine")
	}
	if cfg.WorkerCount < 1 || cfg.WorkerCount > 32 || cfg.QueueCapacity < 1 || cfg.QueueCapacity > 100000 || cfg.RetryCount < 0 || cfg.RetryCount > 5 {
		return fmt.Errorf("Invalid worker, queue or retry limits")
	}
	if math.IsNaN(cfg.SampleRate) || math.IsInf(cfg.SampleRate, 0) || cfg.SampleRate < 0 || cfg.SampleRate > 1 {
		return fmt.Errorf("Sample rate must be between 0 and 1")
	}
	if cfg.HitRetentionDays < 1 || cfg.HitRetentionDays > 3650 || cfg.PassRetentionDays < 1 || cfg.PassRetentionDays > 3650 {
		return fmt.Errorf("Retention must be between 1 and 3650 days")
	}
	if cfg.BlockStatus < 400 || cfg.BlockStatus > 499 || len(cfg.BlockMessage) > 1000 || cfg.BanThreshold < 1 || cfg.BanThreshold > 1000 || cfg.ViolationWindowHours < 1 || cfg.ViolationWindowHours > 8760 {
		return fmt.Errorf("Invalid blocking or ban settings")
	}
	if !slices.Contains([]string{"keyword_only", "keyword_and_api", "api_only"}, cfg.KeywordMode) || !slices.Contains([]string{"all", "include", "exclude"}, cfg.ModelFilter) {
		return fmt.Errorf("Invalid keyword or model filter mode")
	}
	if len(cfg.Groups) > 1000 || len(cfg.ModelGroups) > 1000 || len(cfg.AllowUserIDs) > 10000 || len(cfg.Models) > 1000 || len(cfg.BlockedKeywords) > 10000 || len(cfg.Endpoints) > 32 {
		return fmt.Errorf("Audit configuration exceeds allowed limits")
	}
	if math.IsNaN(cfg.ViolationExtraAmount) || math.IsInf(cfg.ViolationExtraAmount, 0) || cfg.ViolationExtraAmount < 0 || cfg.ViolationExtraAmount > 1000000 {
		return fmt.Errorf("Invalid violation extra charge")
	}
	for _, group := range cfg.Groups {
		if strings.TrimSpace(group) == "" || len(group) > 200 {
			return fmt.Errorf("Invalid audit group")
		}
	}
	for _, group := range cfg.ModelGroups {
		if strings.TrimSpace(group) == "" || len(group) > 200 {
			return fmt.Errorf("Invalid model audit group")
		}
	}
	for _, id := range cfg.AllowUserIDs {
		if id <= 0 {
			return fmt.Errorf("User IDs must be positive")
		}
	}
	for _, name := range cfg.Models {
		if strings.TrimSpace(name) == "" || len(name) > 200 {
			return fmt.Errorf("Invalid model filter")
		}
	}
	for _, word := range cfg.BlockedKeywords {
		if strings.TrimSpace(word) == "" || len([]rune(word)) > 200 {
			return fmt.Errorf("Keywords must contain 1 to 200 characters")
		}
	}
	for key, value := range cfg.Thresholds {
		if !slices.Contains(ModerationCategories, key) || math.IsNaN(value) || math.IsInf(value, 0) || value < 0 || value > 1 {
			return fmt.Errorf("Invalid moderation threshold")
		}
	}
	for _, scanner := range cfg.Scanners {
		if !slices.Contains(PromptAuditScanners, scanner) {
			return fmt.Errorf("Invalid prompt risk category")
		}
	}
	seen := map[string]bool{}
	active := 0
	for _, ep := range cfg.Endpoints {
		if seen[ep.ID] || strings.TrimSpace(ep.ID) == "" || len(ep.ID) > 64 || strings.TrimSpace(ep.Name) == "" || len(ep.Name) > 100 {
			return fmt.Errorf("Audit nodes must have unique IDs and names")
		}
		seen[ep.ID] = true
		if err := ValidateAuditEndpoint(ep); err != nil {
			return err
		}
		if ep.Enabled {
			active++
		}
	}
	if cfg.Enabled && cfg.Mode != "off" {
		if !cfg.AllGroups && len(cfg.Groups) == 0 {
			return fmt.Errorf("Select at least one audit group")
		}
		if module == PromptAuditModule && len(cfg.Scanners) == 0 {
			return fmt.Errorf("Select at least one prompt risk category")
		}
		if active == 0 && (module == PromptAuditModule || cfg.KeywordMode != "keyword_only") {
			return fmt.Errorf("Enable at least one audit node")
		}
	}
	return nil
}

func ValidateAuditEndpoint(ep AuditEndpoint) error {
	u, err := url.Parse(strings.TrimSpace(ep.BaseURL))
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("Audit node URL must be an absolute HTTP or HTTPS URL")
	}
	if strings.TrimSpace(ep.Model) == "" || len(ep.Model) > 200 || len(ep.Token) > 8192 || strings.ContainsAny(ep.Token, "\r\n") {
		return fmt.Errorf("Invalid audit model or API key")
	}
	if ep.TimeoutMS < 100 || ep.TimeoutMS > 30000 || ep.InputLimit < 128 || ep.InputLimit > 100000 {
		return fmt.Errorf("Invalid audit timeout or input limit")
	}
	if ep.Proxy != "" {
		p, err := url.Parse(ep.Proxy)
		if err != nil || p.Host == "" || (p.Scheme != "http" && p.Scheme != "https" && p.Scheme != "socks5" && p.Scheme != "socks5h") {
			return fmt.Errorf("Invalid audit proxy URL")
		}
	}
	return nil
}
