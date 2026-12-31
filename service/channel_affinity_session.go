package service

import (
	"context"
	"encoding/hex"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MoeForge/moego/ojson"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const (
	ginKeyObservedAffinity        = "channel_affinity_observed_id"
	ginKeyAffinityPending         = "channel_affinity_pending"
	ginKeyReplaceDisabledAffinity = "channel_affinity_replace_disabled"
)

// ChannelDispatchSession is deliberately opaque. Never retain a request's API
// key, session header, or body in per-channel load counters.
func ChannelDispatchSession(c *gin.Context) string {
	if c == nil || RequestPolicy(c).SessionMode == "off" {
		return ""
	}
	meta, _ := getChannelAffinityMeta(c)
	return meta.SessionDigest
}

func scopedAffinityDigest(c *gin.Context, modelName, usingGroup, value string) string {
	// Quoting variable-width fields avoids aliases when identifiers contain ':'.
	scoped := strings.Join([]string{
		strconv.Itoa(common.GetContextKeyInt(c, constant.ContextKeyUserId)),
		strconv.Itoa(common.GetContextKeyInt(c, constant.ContextKeyTokenId)),
		strconv.Quote(usingGroup), strconv.Quote(modelName),
		strconv.Quote(c.Request.Method), strconv.Quote(c.Request.URL.Path), strconv.Quote(value),
	}, ":")
	return hex.EncodeToString(common.Sha256Raw([]byte(scoped)))
}

// Client cache keys and Claude account IDs can cover many conversations.
// Accept only recognizable session forms for the built-in CLI fallbacks.
func cliConversationID(path, value string) string {
	if len(value) > 4096 {
		return ""
	}
	if path == "metadata.user_id" {
		if strings.HasPrefix(value, "{") {
			var metadata struct {
				SessionID string `json:"session_id"`
			}
			if err := common.UnmarshalJsonStr(value, &metadata); err == nil {
				return strings.TrimSpace(metadata.SessionID)
			}
		}
		if index := strings.LastIndex(value, "_session_"); index > 0 {
			return strings.TrimSpace(value[index+len("_session_"):])
		}
		return ""
	}
	if id, err := uuid.Parse(value); err == nil && id != uuid.Nil {
		return value
	}
	for _, prefix := range []string{"session-", "session_", "thread-", "thread_", "conv_", "sess-"} {
		if strings.HasPrefix(value, prefix) && len(value) > len(prefix) {
			return value
		}
	}
	return ""
}

type affinityJSONFields map[string]ojson.Result

// Read all JSON alternatives once per matching rule. Cache missing fields too,
// so the generic fallback doesn't scan a large request body twice.
func (fields *affinityJSONFields) load(c *gin.Context, sources []operation_setting.ChannelAffinityKeySource) {
	if *fields == nil {
		*fields = make(affinityJSONFields)
	}
	var paths []string
	for _, src := range sources {
		if _, ok := (*fields)[src.Path]; !ok && src.Type == "gjson" && src.Path != "" {
			paths = append(paths, src.Path)
			(*fields)[src.Path] = ojson.Result{}
		}
	}
	if len(paths) == 0 {
		return
	}
	if c.Request.Body == nil {
		stored, _ := c.Get(common.KeyBodyStorage)
		cached, _ := c.Get(common.KeyRequestBody)
		if stored == nil && cached == nil {
			return
		}
	}
	storage, err := common.GetBodyStorage(c)
	if err != nil {
		return
	}
	values, err := common.ReadBodyJSONFields(storage, paths...)
	if err != nil {
		return
	}
	for i, field := range values {
		(*fields)[paths[i]] = field
	}
}

func channelAffinityIdentity(c *gin.Context, rule operation_setting.ChannelAffinityRule, fields *affinityJSONFields) (string, operation_setting.ChannelAffinityKeySource) {
	for _, src := range rule.KeySources {
		if src.Type != "gjson" {
			if value := extractChannelAffinityValue(c, src); value != "" {
				return value, src
			}
			continue
		}
		if _, ok := (*fields)[src.Path]; !ok {
			fields.load(c, rule.KeySources)
		}
		field := (*fields)[src.Path]
		if !field.Exists() || src.Path == "" || field.Type == ojson.Null {
			continue
		}
		value := strings.TrimSpace(field.String())
		if value == "" {
			continue
		}
		if (src.Path == "prompt_cache_key" || src.Path == "metadata.user_id") && rule.UsesCLIConversationFallback() {
			return cliConversationID(src.Path, value), src
		}
		if field.Type != ojson.String && field.Type != ojson.Number {
			switch src.Path {
			case "thread_id", "conversation_id", "session_id", "metadata.thread_id", "metadata.conversation_id", "metadata.session_id":
				continue
			}
		}
		return value, src
	}
	return "", operation_setting.ChannelAffinityKeySource{}
}

func GetPreferredChannelByAffinity(c *gin.Context, modelName, usingGroup string) (int, bool) {
	key := prepareChannelAffinity(c, modelName, usingGroup)
	if key == "" {
		return 0, false
	}
	id, found, err := getChannelAffinityCache().Get(key)
	if err != nil {
		common.SysError(common.LogText("channel affinity cache get failed: err=%v", err))
		return 0, false
	}
	c.Set(ginKeyObservedAffinity, id)
	return id, found
}

// In-flight choices are process local, last only until the last request exits,
// and never count as successful bindings. Only selection is serialized.
type pendingAffinity struct {
	mu        sync.Mutex
	channelID int
	requests  int
}

var pendingAffinities = struct {
	sync.Mutex
	entries map[string]*pendingAffinity
}{entries: make(map[string]*pendingAffinity)}

func beginChannelAffinitySelection(c *gin.Context, modelName, usingGroup string) (int, bool, func(int)) {
	noSelection := func(int) {}
	key := prepareChannelAffinity(c, modelName, usingGroup)
	if key == "" {
		return 0, false, noSelection
	}
	pendingAffinities.Lock()
	pending := pendingAffinities.entries[key]
	if pending == nil {
		pending = &pendingAffinity{}
		pendingAffinities.entries[key] = pending
	}
	pending.requests++
	pendingAffinities.Unlock()
	c.Set(ginKeyAffinityPending, key)
	// Keep our reference across the lookup so another request's first choice
	// survives a concurrent cache miss. Redis reads do not serialize.
	id, found, err := getChannelAffinityCache().Get(key)
	if err != nil {
		common.SysError(common.LogText("channel affinity cache get failed: err=%v", err))
	}
	if found {
		c.Set(ginKeyObservedAffinity, id)
		ReleaseChannelAffinitySelection(c)
		return id, true, noSelection
	}
	pending.mu.Lock()
	c.Set(ginKeyObservedAffinity, pending.channelID)
	return pending.channelID, pending.channelID > 0, func(selected int) {
		if selected > 0 {
			if pending.channelID == 0 {
				c.Set(ginKeyObservedAffinity, selected)
			}
			pending.channelID = selected
		}
		pending.mu.Unlock()
		if selected <= 0 {
			ReleaseChannelAffinitySelection(c)
		}
	}
}

func ReleaseChannelAffinitySelection(c *gin.Context) {
	if c == nil {
		return
	}
	key := c.GetString(ginKeyAffinityPending)
	if key == "" {
		return
	}
	c.Set(ginKeyAffinityPending, "")
	pendingAffinities.Lock()
	defer pendingAffinities.Unlock()
	if pending := pendingAffinities.entries[key]; pending != nil {
		pending.requests--
		if pending.requests == 0 {
			delete(pendingAffinities.entries, key)
		}
	}
}

// A late success on an old channel must not undo a completed migration.
// Redis compares and writes in one operation across all gateway replicas.
const updateAffinityScript = `
local current = redis.call("GET", KEYS[1])
if current and current ~= ARGV[1] and current ~= ARGV[2] then return 0 end
if ARGV[2] == "0" then return redis.call("DEL", KEYS[1]) end
redis.call("SET", KEYS[1], ARGV[2], "PX", ARGV[3])
return 1`

var affinityWriteMu sync.Mutex

func updateAffinityBinding(key string, observed, next int, ttl time.Duration) (bool, error) {
	if common.RedisEnabled && common.RDB != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		result, err := common.RDB.Eval(ctx, updateAffinityScript, []string{key}, observed, next, ttl.Milliseconds()).Int()
		return result == 1, err
	}
	affinityWriteMu.Lock()
	defer affinityWriteMu.Unlock()
	cache := getChannelAffinityCache()
	current, found, err := cache.Get(key)
	if err != nil || (found && current != observed && current != next) {
		return false, err
	}
	if next == 0 {
		deleted, err := cache.DeleteMany([]string{key})
		return deleted[key], err
	}
	err = cache.SetWithTTL(key, next, ttl)
	return err == nil, err
}
