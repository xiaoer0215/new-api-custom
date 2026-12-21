package service

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func useDefaultSessionRules(t *testing.T) {
	t.Helper()
	setting := operation_setting.GetChannelAffinitySetting()
	original := *setting
	snapshot, err := model.BuildRequestPolicy(nil)
	require.NoError(t, err)
	*setting = snapshot.Affinity
	t.Cleanup(func() { *setting = original })
}

func sessionRequest(t *testing.T, path, body, session string) *gin.Context {
	t.Helper()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Request.Header.Set("Session-Id", session)
	c.Set("id", 100)
	c.Set("token_id", 200)
	t.Cleanup(func() {
		ReleaseChannelAffinitySelection(c)
		common.CleanupBodyStorage(c)
	})
	return c
}

func TestAffinityConversationIsolation(t *testing.T) {
	useDefaultSessionRules(t)
	const body = `{"prompt_cache_key":"shared-cache"}`
	const path = "/v1/responses"
	const name = "gpt-example"
	seed := sessionRequest(t, path, body, t.Name())
	_, found := GetPreferredChannelByAffinity(seed, name, "default")
	require.False(t, found)
	require.Equal(t, "prefer", RequestPolicy(seed).SessionMode)
	require.False(t, ShouldSkipRetryAfterChannelAffinityFailure(seed))
	RecordChannelAffinity(seed, 301)
	t.Cleanup(func() { ClearCurrentChannelAffinityCache(seed) })
	session := ChannelDispatchSession(seed)
	require.NotEmpty(t, session)
	assert.NotContains(t, session, t.Name())
	for _, tc := range []struct {
		name, path, model, group, session string
		user, token                       int
		hit                               bool
	}{
		{"same conversation", path, name, "default", t.Name(), 100, 200, true},
		{"other session", path, name, "default", "session-B", 100, 200, false},
		{"other customer", path, name, "default", t.Name(), 102, 200, false},
		{"other API key", path, name, "default", t.Name(), 100, 202, false},
		{"other model", path, "gpt-other", "default", t.Name(), 100, 200, false},
		{"other group", path, name, "vip", t.Name(), 100, 200, false},
		{"other protocol", "/v1/chat/completions", name, "default", t.Name(), 100, 200, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := sessionRequest(t, tc.path, body, tc.session)
			c.Set("id", tc.user)
			c.Set("token_id", tc.token)
			id, hit := GetPreferredChannelByAffinity(c, tc.model, tc.group)
			require.Equal(t, tc.hit, hit)
			require.NotEmpty(t, ChannelDispatchSession(c))
			if hit {
				assert.Equal(t, 301, id)
				assert.Equal(t, session, ChannelDispatchSession(c))
			} else {
				assert.NotEqual(t, session, ChannelDispatchSession(c))
			}
		})
	}
}

func TestAffinityConversationIdentifiers(t *testing.T) {
	useDefaultSessionRules(t)
	for _, tc := range []struct {
		name, path, model, body string
		hasSession, passthrough bool
	}{
		{"shared cache", "/v1/responses", "gpt-test", `{"prompt_cache_key":"default"}`, false, true},
		{"codex id", "/v1/responses", "gpt-test", `{"prompt_cache_key":"b458714d-b8d5-48bc-a61b-54076c7479f6"}`, true, true},
		{"account", "/v1/messages", "claude-test", `{"metadata":{"user_id":"user@example.com"}}`, false, true},
		{"claude session", "/v1/messages", "claude-test", `{"metadata":{"user_id":"user_u_account_a_session_abc"}}`, true, true},
		{"claude json", "/v1/messages", "claude-test", `{"metadata":{"user_id":"{\"session_id\":\"s\"}"}}`, true, true},
		{"chat id", "/v1/chat/completions", "other", `{"metadata":{"conversation_id":"chat-3"}}`, true, false},
		{"no id", "/v1/chat/completions", "other", `{"user":"only-a-user"}`, false, false},
		{"invalid id", "/v1/chat/completions", "other", `{"session_id":false}`, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := sessionRequest(t, tc.path, tc.body, "")
			GetPreferredChannelByAffinity(c, tc.model, "default")
			assert.Equal(t, tc.hasSession, ChannelDispatchSession(c) != "")
			_, applied := ApplyChannelAffinityOverrideTemplate(c, nil)
			assert.Equal(t, tc.passthrough, applied)
		})
	}
}

func TestAffinityInFlightChoiceAndMigration(t *testing.T) {
	useDefaultSessionRules(t)
	newRequest := func() *gin.Context {
		return sessionRequest(t, "/v1/chat/completions", "{}", t.Name())
	}
	first, second, observer := newRequest(), newRequest(), newRequest()
	_, hit, finish := beginChannelAffinitySelection(first, "m", "g")
	require.False(t, hit)
	finish(280)
	channel, hit, finish := beginChannelAffinitySelection(second, "m", "g")
	finish(channel)
	require.True(t, hit)
	require.Equal(t, 280, channel)
	_, hit = GetPreferredChannelByAffinity(observer, "m", "g")
	require.False(t, hit, "in-flight choices are not permanent bindings")
	ReleaseChannelAffinitySelection(first)
	ReleaseChannelAffinitySelection(second)
	_, hit, finish = beginChannelAffinitySelection(first, "m", "g")
	finish(280)
	require.False(t, hit, "failed requests cannot establish a binding")
	RecordChannelAffinity(first, 280)
	ReleaseChannelAffinitySelection(first)
	channel, hit = GetPreferredChannelByAffinity(second, "m", "g")
	require.True(t, hit)
	require.Equal(t, 280, channel)
	second.Set("channel_id", 301)
	RecordChannelAffinity(second, 280)
	t.Cleanup(func() { ClearCurrentChannelAffinityCache(second) })
	RecordChannelAffinity(first, 280)
	assert.False(t, ClearCurrentChannelAffinityCache(first), "late invalidation must not drop a newer binding")
	channel, hit = GetPreferredChannelByAffinity(observer, "m", "g")
	require.True(t, hit)
	assert.Equal(t, 301, channel, "a slow original response cannot move the session back")
}

func TestAffinitySwitchDisabledOnlyBindsSuccessfulChannels(t *testing.T) {
	useDefaultSessionRules(t)
	operation_setting.GetChannelAffinitySetting().SwitchOnSuccess = false
	newRequest := func() *gin.Context {
		return sessionRequest(t, "/v1/chat/completions", "{}", t.Name())
	}
	first, second, observer := newRequest(), newRequest(), newRequest()
	_, hit, finish := beginChannelAffinitySelection(first, "m", "g")
	finish(280)
	require.False(t, hit)
	first.Set("channel_id", 301)
	RecordChannelAffinity(first, 280)
	t.Cleanup(func() { ClearCurrentChannelAffinityCache(first) })

	id, hit := GetPreferredChannelByAffinity(second, "m", "g")
	require.True(t, hit)
	require.Equal(t, 301, id, "only the successful retry can establish a new binding")
	second.Set("channel_id", 302)
	RecordChannelAffinity(second, 302)
	id, hit = GetPreferredChannelByAffinity(observer, "m", "g")
	require.True(t, hit)
	require.Equal(t, 301, id, "an existing binding must survive a temporary switch")
}

func TestAffinityRedisMigration(t *testing.T) {
	useDefaultSessionRules(t)
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	previous, enabled := common.RDB, common.RedisEnabled
	// The cache singleton captures the Redis client at construction.
	previousCache := getChannelAffinityCache()
	common.RDB, common.RedisEnabled = client, true
	channelAffinityCacheOnce = sync.Once{}
	getChannelAffinityCache()
	t.Cleanup(func() {
		common.RDB, common.RedisEnabled = previous, enabled
		channelAffinityCache = previousCache
		require.NoError(t, client.Close())
	})
	newRequest := func() *gin.Context {
		return sessionRequest(t, "/v1/chat/completions", "{}", t.Name())
	}
	first, second, observer := newRequest(), newRequest(), newRequest()
	_, found := GetPreferredChannelByAffinity(first, "m", "g")
	require.False(t, found)
	RecordChannelAffinity(first, 280)
	key, seconds, ok := getChannelAffinityContext(first)
	require.True(t, ok)
	require.Equal(t, []string{key}, server.Keys())
	require.NotContains(t, key, t.Name())
	ttl := time.Duration(seconds) * time.Second
	require.Positive(t, ttl)
	assert.Equal(t, ttl, server.TTL(key))

	id, found := GetPreferredChannelByAffinity(second, "m", "g")
	require.True(t, found)
	require.Equal(t, 280, id)
	RecordChannelAffinity(second, 301)
	RecordChannelAffinity(first, 280)
	assert.False(t, ClearCurrentChannelAffinityCache(first))
	id, found = GetPreferredChannelByAffinity(observer, "m", "g")
	require.True(t, found)
	require.Equal(t, 301, id)
	assert.True(t, ClearCurrentChannelAffinityCache(observer))
	require.Empty(t, server.Keys())
	RecordChannelAffinity(observer, 301)
	require.True(t, server.Exists(key))
	server.FastForward(ttl)
	_, found = GetPreferredChannelByAffinity(first, "m", "g")
	assert.False(t, found)
}
