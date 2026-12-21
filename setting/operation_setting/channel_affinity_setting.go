package operation_setting

import (
	"reflect"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

type ChannelAffinityKeySource struct {
	Type string `json:"type"` // context_int, context_string, request_header, gjson
	Key  string `json:"key,omitempty"`
	Path string `json:"path,omitempty"`
}

type ChannelAffinityRule struct {
	Name             string                     `json:"name"`
	ModelRegex       []string                   `json:"model_regex"`
	PathRegex        []string                   `json:"path_regex"`
	UserAgentInclude []string                   `json:"user_agent_include,omitempty"`
	KeySources       []ChannelAffinityKeySource `json:"key_sources"`

	ValueRegex string `json:"value_regex"`
	TTLSeconds int    `json:"ttl_seconds"`

	ParamOverrideTemplate map[string]any `json:"param_override_template,omitempty"`

	SkipRetryOnFailure bool `json:"skip_retry_on_failure"`
	// "inherit" uses the global default; off/prefer/strict override it.
	// Empty preserves the legacy SkipRetryOnFailure behavior.
	SessionMode string `json:"session_mode,omitempty"`

	IncludeUsingGroup bool `json:"include_using_group"`
	IncludeModelName  bool `json:"include_model_name"`
	IncludeRuleName   bool `json:"include_rule_name"`
}

type ChannelAffinitySetting struct {
	Enabled bool `json:"enabled"`
	// Default for rules with SessionMode "inherit". Empty defaults to "prefer".
	SessionMode           string                `json:"session_mode"`
	SwitchOnSuccess       bool                  `json:"switch_on_success"`
	KeepOnChannelDisabled bool                  `json:"keep_on_channel_disabled"`
	MaxEntries            int                   `json:"max_entries"`
	DefaultTTLSeconds     int                   `json:"default_ttl_seconds"`
	Rules                 []ChannelAffinityRule `json:"rules"`
}

// Keep Codex CLI passthrough aligned with upstream. Codex uses lower-case
// header names, while HTTP matching here is case-insensitive.
// Request session/thread headers:
// https://github.com/openai/codex/commit/7c7b4861d88960f7e3bd5b7f30f8351be666dd84
// Responses metadata headers/client_metadata:
// https://github.com/openai/codex/commit/14df0e8833aad0d6d78287954b61ffac67af936c
// x-codex-turn-state response/request round trip:
// https://github.com/openai/codex/commit/ebdd8795e924a8149b616e46ca2ed7848c207a4b
var codexCliPassThroughHeaders = []string{
	"Originator",
	"Session_id",
	"Thread_id",
	"Session-Id",
	"Thread-Id",
	"X-Client-Request-Id",
	"User-Agent",
	"X-Codex-Beta-Features",
	"X-Codex-Turn-State",
	"X-Codex-Turn-Metadata",
	"X-Codex-Window-Id",
	"X-Codex-Parent-Thread-Id",
	//"X-Codex-Installation-Id",
	"X-OpenAI-Subagent",
	"X-OpenAI-Memgen-Request",
	//"X-OAI-Attestation",
	"X-ResponsesAPI-Include-Timing-Metrics",
	"X-OpenAI-Internal-Codex-Responses-Lite",
}

var claudeCliPassThroughHeaders = []string{
	"X-Stainless-Arch",
	"X-Stainless-Lang",
	"X-Stainless-Os",
	"X-Stainless-Package-Version",
	"X-Stainless-Retry-Count",
	"X-Stainless-Runtime",
	"X-Stainless-Runtime-Version",
	"X-Stainless-Timeout",
	"User-Agent",
	"X-App",
	"Anthropic-Beta",
	"Anthropic-Dangerous-Direct-Browser-Access",
	"Anthropic-Version",
}

func buildPassHeaderTemplate(headers []string) map[string]any {
	clonedHeaders := make([]string, 0, len(headers))
	clonedHeaders = append(clonedHeaders, headers...)
	return map[string]any{
		"operations": []map[string]any{
			{
				"mode":        "pass_headers",
				"value":       clonedHeaders,
				"keep_origin": true,
			},
		},
	}
}

func buildCodexPassHeaderTemplate() map[string]any {
	requestHeaders := make([]string, 0, len(codexCliPassThroughHeaders))
	requestHeaders = append(requestHeaders, codexCliPassThroughHeaders...)
	return map[string]any{
		"operations": []map[string]any{
			{
				"mode":        "pass_headers",
				"value":       requestHeaders,
				"keep_origin": true,
			},
		},
	}
}

// Keep the original templates for exact comparisons when reading saved settings.
func legacyAffinityRules() []ChannelAffinityRule {
	return []ChannelAffinityRule{
		{
			Name:       "codex cli trace",
			ModelRegex: []string{"^gpt-.*$"},
			PathRegex:  []string{"/v1/responses"},
			KeySources: []ChannelAffinityKeySource{
				{Type: "gjson", Path: "prompt_cache_key"},
			},
			ValueRegex:            "",
			TTLSeconds:            0,
			ParamOverrideTemplate: buildCodexPassHeaderTemplate(),
			SkipRetryOnFailure:    true,
			IncludeUsingGroup:     true,
			IncludeRuleName:       true,
			UserAgentInclude:      nil,
		},
		{
			Name:       "claude cli trace",
			ModelRegex: []string{"^claude-.*$"},
			PathRegex:  []string{"/v1/messages"},
			KeySources: []ChannelAffinityKeySource{
				{Type: "gjson", Path: "metadata.user_id"},
			},
			ValueRegex:            "",
			TTLSeconds:            0,
			ParamOverrideTemplate: buildPassHeaderTemplate(claudeCliPassThroughHeaders),
			SkipRetryOnFailure:    true,
			IncludeUsingGroup:     true,
			IncludeRuleName:       true,
			UserAgentInclude:      nil,
		},
	}
}

var conversationSources = []ChannelAffinityKeySource{
	{Type: "request_header", Key: "Thread-Id"},
	{Type: "request_header", Key: "Thread_id"},
	{Type: "request_header", Key: "X-Thread-Id"},
	{Type: "request_header", Key: "X-Conversation-Id"},
	{Type: "request_header", Key: "Conversation-Id"},
	{Type: "request_header", Key: "Session-Id"},
	{Type: "request_header", Key: "Session_id"},
	{Type: "request_header", Key: "X-Session-Id"},
	{Type: "request_header", Key: "X-Claude-Code-Session-Id"},
	{Type: "gjson", Path: "thread_id"},
	{Type: "gjson", Path: "conversation_id"},
	{Type: "gjson", Path: "session_id"},
	{Type: "gjson", Path: "metadata.thread_id"},
	{Type: "gjson", Path: "metadata.conversation_id"},
	{Type: "gjson", Path: "metadata.session_id"},
}

// A copied or renamed CLI template must still reject account-wide identifiers.
// Custom source lists retain the administrator's original extraction behavior.
func (rule ChannelAffinityRule) UsesCLIConversationFallback() bool {
	return len(rule.KeySources) == len(conversationSources)+1 &&
		slices.Equal(rule.KeySources[:len(conversationSources)], conversationSources)
}

func defaultAffinityRules() []ChannelAffinityRule {
	rules := append(legacyAffinityRules(), ChannelAffinityRule{
		Name:              "conversation trace",
		ModelRegex:        []string{"^.+$"},
		PathRegex:         []string{"^/(v1/(chat/completions|responses|messages)|pg/chat/completions|v1beta/models/[^/]+:(streamGenerateContent|generateContent))$"},
		IncludeUsingGroup: true,
		IncludeRuleName:   true,
	})
	for i := range rules {
		rule := &rules[i]
		rule.SessionMode, rule.SkipRetryOnFailure, rule.IncludeModelName = "inherit", false, true
		rule.KeySources = slices.Concat(conversationSources, rule.KeySources)
	}
	return rules
}

// Resolve only the unmodified original pair in memory. Keep extension fields,
// explicitly saved modes (including strict), and custom templates untouched.
func ResolveBuiltinAffinityRules(raw string) (string, error) {
	if !strings.Contains(raw, "codex cli trace") || !strings.Contains(raw, "claude cli trace") {
		return raw, nil
	}
	var saved, original []map[string]any
	if err := common.UnmarshalJsonStr(raw, &saved); err != nil {
		return raw, err
	}
	if len(saved) != 2 {
		return raw, nil
	}
	legacy, err := common.Marshal(legacyAffinityRules())
	if err != nil {
		return raw, err
	}
	if err := common.Unmarshal(legacy, &original); err != nil {
		return raw, err
	}
	if !reflect.DeepEqual(saved, original) {
		return raw, nil
	}
	updated, err := common.Marshal(defaultAffinityRules())
	return string(updated), err
}

var channelAffinitySetting = ChannelAffinitySetting{
	Enabled:               true,
	SwitchOnSuccess:       true,
	KeepOnChannelDisabled: false,
	MaxEntries:            100_000,
	DefaultTTLSeconds:     3600,
	Rules:                 defaultAffinityRules(),
}

func init() {
	config.GlobalConfig.Register("channel_affinity_setting", &channelAffinitySetting)
}

func GetChannelAffinitySetting() *ChannelAffinitySetting {
	return &channelAffinitySetting
}
