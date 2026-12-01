package service

// Adapted from Wei-Shaw/sub2api openai_cyber_transcript.go (LGPL-3.0).
// Upstream revision and license are recorded in docs/sub2api-cyber.md.

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

const maxCyberTranscriptLookupKeys = 256

type cyberTranscriptKeys struct {
	lookup        []string
	preLatestUser string
	truncated     bool
}

func cyberSessionIdentity(c *gin.Context) string {
	return fmt.Sprintf("user=%d|token=%d", c.GetInt("id"), c.GetInt("token_id"))
}

func cyberSessionHash(identity, value string) string {
	if value == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(identity + "|" + value))
	return hex.EncodeToString(sum[:])
}

func cyberExplicitSessionKey(c *gin.Context, body []byte) string {
	for _, name := range []string{"Session_id", "Conversation_id", "X-Session-ID", "X-Conversation-ID", "X-Claude-Code-Session-Id"} {
		if value := strings.TrimSpace(c.GetHeader(name)); value != "" {
			return cyberSessionHash(cyberSessionIdentity(c), "explicit="+value)
		}
	}
	for _, path := range []string{"session_id", "conversation_id", "metadata.session_id", "prompt_cache_key"} {
		value := gjson.GetBytes(body, path)
		if value.Type == gjson.String && strings.TrimSpace(value.Str) != "" {
			return cyberSessionHash(cyberSessionIdentity(c), "explicit="+strings.TrimSpace(value.Str))
		}
	}
	return ""
}

func cyberSessionScopeKey(c *gin.Context) string {
	return cyberSessionHash(cyberSessionIdentity(c), "scope="+strings.TrimSpace(c.ClientIP())+"|ua="+strings.ToLower(strings.TrimSpace(c.GetHeader("User-Agent"))))
}

// Sort JSON object keys without losing precision in numeric history fields.
func canonicalCyberJSON(value gjson.Result) string {
	if value.IsObject() {
		fields := make(map[string]gjson.Result)
		var keys []string
		value.ForEach(func(key, item gjson.Result) bool {
			keys = append(keys, key.Str)
			fields[key.Str] = item
			return true
		})
		sort.Strings(keys)
		var parts []string
		for _, key := range keys {
			encoded, _ := common.Marshal(key)
			parts = append(parts, string(encoded)+":"+canonicalCyberJSON(fields[key]))
		}
		return "{" + strings.Join(parts, ",") + "}"
	}
	if value.IsArray() {
		var parts []string
		value.ForEach(func(_, item gjson.Result) bool {
			parts = append(parts, canonicalCyberJSON(item))
			return true
		})
		return "[" + strings.Join(parts, ",") + "]"
	}
	if value.Type == gjson.String {
		encoded, _ := common.Marshal(value.Str)
		return string(encoded)
	}
	return value.Raw
}

func deriveCyberTranscriptKeys(identity string, body []byte) cyberTranscriptKeys {
	result := cyberTranscriptKeys{}
	if !gjson.ValidBytes(body) {
		return result
	}
	root := gjson.ParseBytes(body)
	if root.Get("type").String() == "response.create" && root.Get("response").IsObject() {
		root = root.Get("response")
	}
	h := sha256.New()
	_, _ = h.Write([]byte("cyber-transcript:v3|" + identity))
	for _, field := range []string{"instructions", "system"} {
		value := root.Get(field)
		if value.Exists() && !(value.Type == gjson.String && strings.TrimSpace(value.Str) == "") {
			_, _ = h.Write([]byte("|" + field + "=" + canonicalCyberJSON(value)))
		}
	}
	sequence := root.Get("messages")
	if !sequence.Exists() {
		sequence = root.Get("input")
	}
	if sequence.Type == gjson.String && strings.TrimSpace(sequence.Str) != "" {
		_, _ = h.Write([]byte("|item=" + canonicalCyberJSON(sequence)))
		result.lookup = []string{hex.EncodeToString(h.Sum(nil))}
		return result
	}
	if !sequence.IsArray() {
		return result
	}
	hasModelHistory := false
	lastKey := ""
	sequence.ForEach(func(_, item gjson.Result) bool {
		if cyberTranscriptStartsUserTurn(item) && hasModelHistory && lastKey != "" {
			result.preLatestUser = lastKey
		}
		_, _ = h.Write([]byte("|item=" + canonicalCyberJSON(item)))
		lastKey = hex.EncodeToString(h.Sum(nil))
		if len(result.lookup) == maxCyberTranscriptLookupKeys {
			result.truncated = true
			copy(result.lookup, result.lookup[1:])
			result.lookup[len(result.lookup)-1] = lastKey
		} else {
			result.lookup = append(result.lookup, lastKey)
		}
		switch strings.ToLower(strings.TrimSpace(item.Get("role").String())) {
		case "assistant", "model":
			hasModelHistory = true
		}
		switch strings.ToLower(strings.TrimSpace(item.Get("type").String())) {
		case "output_text", "function_call", "tool_call", "custom_tool_call", "computer_call":
			hasModelHistory = true
		}
		return true
	})
	return result
}

func cyberTranscriptStartsUserTurn(item gjson.Result) bool {
	if strings.EqualFold(strings.TrimSpace(item.Get("role").String()), "user") {
		content := item.Get("content")
		if !content.IsArray() {
			return content.Exists()
		}
		hasUserContent := false
		content.ForEach(func(_, block gjson.Result) bool {
			switch strings.ToLower(strings.TrimSpace(block.Get("type").String())) {
			case "tool_result", "function_call_output", "custom_tool_call_output", "computer_call_output":
			default:
				hasUserContent = true
			}
			return !hasUserContent
		})
		return hasUserContent
	}
	return strings.EqualFold(strings.TrimSpace(item.Get("type").String()), "input_text")
}
