package service

import (
	"context"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/gin-gonic/gin"
	"github.com/samber/hot"
)

type cyberSessionStore interface {
	Find(context.Context, []string) (string, error)
	Mark(context.Context, []string, time.Duration) error
}

type cyberSessionCache struct {
	memory *hot.HotCache[string, int]
}

var cyberSessions cyberSessionStore = &cyberSessionCache{
	memory: hot.NewHotCache[string, int](hot.LRU, 100000).WithTTL(time.Hour).WithJanitor().Build(),
}

func (cache *cyberSessionCache) Find(ctx context.Context, keys []string) (string, error) {
	if len(keys) == 0 {
		return "", nil
	}
	if common.RedisEnabled && common.RDB != nil {
		ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
		defer cancel()
		for start := 0; start < len(keys); start += 128 {
			end := min(start+128, len(keys))
			redisKeys := make([]string, end-start)
			for i, key := range keys[start:end] {
				redisKeys[i] = "newapi:cyber:" + key
			}
			values, err := common.RDB.MGet(ctx, redisKeys...).Result()
			if err != nil {
				return "", err
			}
			for i, value := range values {
				if value != nil {
					return keys[start+i], nil
				}
			}
		}
		return "", nil
	}
	for _, key := range keys {
		_, found, err := cache.memory.Get(key)
		if err != nil {
			return "", err
		}
		if found {
			return key, nil
		}
	}
	return "", nil
}

func (cache *cyberSessionCache) Mark(ctx context.Context, keys []string, ttl time.Duration) error {
	if common.RedisEnabled && common.RDB != nil {
		ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
		defer cancel()
		pipe := common.RDB.TxPipeline()
		for _, key := range keys {
			pipe.Set(ctx, "newapi:cyber:"+key, "1", ttl)
		}
		_, err := pipe.Exec(ctx)
		return err
	}
	for _, key := range keys {
		cache.memory.SetWithTTL(key, 1, ttl)
	}
	return nil
}

func findCyberSessionBlocked(c *gin.Context, body []byte) (string, error) {
	ctx := c.Request.Context()
	if key := cyberExplicitSessionKey(c, body); key != "" {
		found, err := cyberSessions.Find(ctx, []string{"session:" + key})
		if err != nil || found != "" {
			return found, err
		}
	}
	active, err := cyberSessions.Find(ctx, []string{"scope:" + cyberSessionScopeKey(c)})
	if err != nil || active == "" {
		return "", err
	}
	transcript := deriveCyberTranscriptKeys(cyberSessionIdentity(c), body)
	if transcript.truncated {
		return "transcript_lookup_limit_exceeded", nil
	}
	keys := make([]string, len(transcript.lookup))
	for i, key := range transcript.lookup {
		keys[i] = "transcript:" + key
	}
	return cyberSessions.Find(ctx, keys)
}

func markCyberSessionBlocked(c *gin.Context, state *cyberRequestState) []string {
	var keys []string
	if key := cyberExplicitSessionKey(c, state.body); key != "" {
		keys = append(keys, "session:"+key)
	}
	transcript := deriveCyberTranscriptKeys(cyberSessionIdentity(c), state.body)
	if len(transcript.lookup) > 0 {
		keys = append(keys, "transcript:"+transcript.lookup[len(transcript.lookup)-1])
		if transcript.preLatestUser != "" {
			keys = append(keys, "transcript:"+transcript.preLatestUser)
		}
		keys = append(keys, "scope:"+cyberSessionScopeKey(c))
	}
	if len(keys) > 0 {
		// Persist the hit even if the client disconnected after the terminal frame.
		ctx := context.WithoutCancel(c.Request.Context())
		if err := cyberSessions.Mark(ctx, keys, time.Duration(state.policy.TTLSeconds)*time.Second); err != nil {
			logger.LogWarn(c, fmt.Sprintf("cyber session block write failed: %v", err))
		}
	}
	return keys
}
