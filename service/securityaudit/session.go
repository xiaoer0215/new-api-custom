package securityaudit

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

func auditSessionKey(c *gin.Context, envelope, root gjson.Result) string {
	var identity string
	for _, name := range []string{"X-Conversation-ID", "Conversation_id", "X-Session-ID", "Session_id", "X-Claude-Code-Session-Id"} {
		if value := strings.TrimSpace(c.GetHeader(name)); value != "" {
			identity = "explicit:" + value
			break
		}
	}
	if identity == "" {
		for _, source := range []gjson.Result{root, envelope} {
			for _, path := range []string{"conversation_id", "session_id", "metadata.conversation_id", "metadata.session_id"} {
				value := source.Get(path)
				if value.Type == gjson.String && strings.TrimSpace(value.Str) != "" {
					identity = "explicit:" + strings.TrimSpace(value.Str)
					break
				}
			}
			if identity != "" {
				break
			}
		}
	}
	if identity == "" {
		// A shared IP, user-agent or prompt-cache key cannot identify a conversation.
		// The first user turn remains stable as full-history clients append turns.
		for _, field := range []string{"messages", "input", "contents", "prompt", "query"} {
			sequence := root.Get(field)
			if sequence.Type == gjson.String && strings.TrimSpace(sequence.Str) != "" {
				identity = "opening:" + canonicalAuditSessionJSON(sequence)
				break
			}
			if !sequence.IsArray() {
				continue
			}
			sequence.ForEach(func(_, item gjson.Result) bool {
				role := strings.ToLower(strings.TrimSpace(item.Get("role").String()))
				kind := strings.ToLower(strings.TrimSpace(item.Get("type").String()))
				if role == "user" || role == "" && (kind == "" || kind == "message" || kind == "input_text") {
					identity = "opening:" + canonicalAuditSessionJSON(item)
					return false
				}
				return true
			})
			if identity != "" {
				break
			}
		}
	}
	if identity == "" {
		// Without an ID or an opening turn, suppressing unrelated requests is worse
		// than notifying again. Old queued snapshots also use request-level identity.
		identity = "request:" + c.GetString(common.RequestIdKey)
		if identity == "request:" {
			identity += common.GetUUID()
		}
	}
	digest := sha256.Sum256([]byte(fmt.Sprintf("audit-session:v1|user=%d|%s", c.GetInt("id"), identity)))
	return hex.EncodeToString(digest[:])
}

func canonicalAuditSessionJSON(value gjson.Result) string {
	if value.IsObject() {
		fields := map[string]gjson.Result{}
		var keys []string
		value.ForEach(func(key, item gjson.Result) bool {
			keys = append(keys, key.Str)
			fields[key.Str] = item
			return true
		})
		slices.Sort(keys)
		var parts []string
		for _, key := range keys {
			encoded, _ := common.Marshal(key)
			parts = append(parts, string(encoded)+":"+canonicalAuditSessionJSON(fields[key]))
		}
		return "{" + strings.Join(parts, ",") + "}"
	}
	if value.IsArray() {
		var parts []string
		value.ForEach(func(_, item gjson.Result) bool {
			parts = append(parts, canonicalAuditSessionJSON(item))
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
