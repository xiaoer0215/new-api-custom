package middleware

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
)

const loginFailureKeyPrefix = "loginFailure:v1:ip:"
const maxLoginProtectionWindow = 24 * time.Hour

var loginRateLimiter common.InMemoryRateLimiter
var loginFailureLimiter common.InMemoryRateLimiter
var activeLoginValidations atomic.Int64

var loginProtectionCounters struct {
	failedCredentials  atomic.Uint64
	rateLimited        atomic.Uint64
	concurrencyLimited atomic.Uint64
	challengeRequired  atomic.Uint64
	challengeRejected  atomic.Uint64
}

type LoginProtectionStats struct {
	FailedCredentials  uint64 `json:"failed_credentials"`
	RateLimited        uint64 `json:"rate_limited"`
	ConcurrencyLimited uint64 `json:"concurrency_limited"`
	ChallengeRequired  uint64 `json:"challenge_required"`
	ChallengeRejected  uint64 `json:"challenge_rejected"`
	ActiveValidations  int64  `json:"active_validations"`
}

func init() {
	loginRateLimiter.Init(maxLoginProtectionWindow)
	loginFailureLimiter.Init(maxLoginProtectionWindow)
}

// LoginRateLimit applies the configurable login-only sliding-window limit.
func LoginRateLimit() gin.HandlerFunc {
	return func(c *gin.Context) {
		config := system_setting.GetBotProtectionConfig()
		if !config.LoginRateLimitEnabled {
			c.Next()
			return
		}

		allowed := false
		if common.RedisEnabled {
			var ttl int64
			var err error
			allowed, _, ttl, err = redisFixedWindowTake(
				c.Request.Context(),
				redisIPRateLimitKey("LOGIN", c.ClientIP()),
				config.LoginRateLimitRequests,
				int64(config.LoginRateLimitSeconds),
			)
			if err != nil {
				if requestCanceledByClient(c, err) {
					c.AbortWithStatus(statusClientClosedRequest)
					return
				}
				logger.LogError(c.Request.Context(), common.LogText("login rate limit check failed: %v", err))
				c.Status(http.StatusServiceUnavailable)
				c.Abort()
				return
			}
			if !allowed {
				loginProtectionCounters.rateLimited.Add(1)
				writeRateLimited(c, ttl)
				return
			}
		} else {
			allowed = loginRateLimiter.Request(
				"LOGIN:"+c.ClientIP(),
				config.LoginRateLimitRequests,
				int64(config.LoginRateLimitSeconds),
			)
			if !allowed {
				loginProtectionCounters.rateLimited.Add(1)
				writeRateLimited(c, int64(config.LoginRateLimitSeconds))
				return
			}
		}
		c.Next()
	}
}

// LoginValidationConcurrencyLimit caps concurrent password-validation flows.
func LoginValidationConcurrencyLimit() gin.HandlerFunc {
	return func(c *gin.Context) {
		config := system_setting.GetBotProtectionConfig()
		if !config.LoginConcurrencyEnabled {
			c.Next()
			return
		}

		limit := int64(config.LoginMaxConcurrency)
		for {
			active := activeLoginValidations.Load()
			if active >= limit {
				loginProtectionCounters.concurrencyLimited.Add(1)
				c.Header("Retry-After", "1")
				c.Status(http.StatusTooManyRequests)
				c.Abort()
				return
			}
			if activeLoginValidations.CompareAndSwap(active, active+1) {
				break
			}
		}

		defer activeLoginValidations.Add(-1)
		c.Next()
	}
}

// LoginFailureChallengeCheck asks for Turnstile before taking a password
// validation slot after the configured number of failed credentials.
func LoginFailureChallengeCheck() gin.HandlerFunc {
	return func(c *gin.Context) {
		config := system_setting.GetBotProtectionConfig()
		if !config.LoginFailureChallenge || c.GetString("turnstile_verified_scope") == TurnstileLoginFlood {
			c.Next()
			return
		}

		count, err := getLoginFailureCount(c, config.LoginFailureWindowSecs)
		if err != nil {
			logger.LogError(c.Request.Context(), common.LogText("login failure challenge check failed: %v", err))
			common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Login verification is temporarily unavailable."))
			c.Abort()
			return
		}
		if count < config.LoginFailureThreshold {
			c.Next()
			return
		}

		loginProtectionCounters.challengeRequired.Add(1)
		if c.GetString("turnstile_verified_scope") == TurnstileLoginRegister {
			c.Next()
			return
		}
		if strings.TrimSpace(c.Query("turnstile")) == "" {
			common.ApiErrorT(c, "Complete Turnstile verification to continue.")
			c.Abort()
			return
		}
		if !CheckTurnstile(c, TurnstileLoginFailures) {
			loginProtectionCounters.challengeRejected.Add(1)
			return
		}
		c.Next()
	}
}

func RecordLoginCredentialFailure(c *gin.Context) {
	loginProtectionCounters.failedCredentials.Add(1)
	if value, exists := c.Get(loginFloodContextKey); exists {
		entry := value.(*loginFloodHost)
		entry.guard.mu.Lock()
		entry.FailedCredentials++
		entry.guard.mu.Unlock()
	}
	config := system_setting.GetBotProtectionConfig()
	if common.RedisEnabled {
		key := loginFailureRedisKey(c.ClientIP(), config.LoginFailureWindowSecs)
		const recordFailureScript = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
else
  local ttl = redis.call('TTL', KEYS[1])
  if ttl < 0 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
end
return count
`
		_, err := common.RDB.Eval(
			c.Request.Context(),
			recordFailureScript,
			[]string{key},
			config.LoginFailureWindowSecs,
		).Result()
		if err != nil {
			logger.LogError(c.Request.Context(), common.LogText("login failure counter update failed: %v", err))
		}
		return
	}
	key := loginFailureMemoryKey(c.ClientIP(), config.LoginFailureWindowSecs)
	loginFailureLimiter.Request(key, config.LoginFailureThreshold+1, int64(config.LoginFailureWindowSecs))
}

func ClearLoginCredentialFailures(c *gin.Context) {
	config := system_setting.GetBotProtectionConfig()
	if common.RedisEnabled {
		if err := common.RDB.Del(c.Request.Context(), loginFailureRedisKey(c.ClientIP(), config.LoginFailureWindowSecs)).Err(); err != nil {
			logger.LogError(c.Request.Context(), common.LogText("login failure counter clear failed: %v", err))
		}
		return
	}
	loginFailureLimiter.Clear(loginFailureMemoryKey(c.ClientIP(), config.LoginFailureWindowSecs))
}

func getLoginFailureCount(c *gin.Context, windowSeconds int) (int, error) {
	if !common.RedisEnabled {
		return loginFailureLimiter.Count(loginFailureMemoryKey(c.ClientIP(), windowSeconds), int64(windowSeconds)), nil
	}
	value, err := common.RDB.Get(c.Request.Context(), loginFailureRedisKey(c.ClientIP(), windowSeconds)).Int()
	if errors.Is(err, redis.Nil) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	return value, nil
}

func loginFailureMemoryKey(ip string, windowSeconds int) string {
	return fmt.Sprintf("login-failure:%d:%s", windowSeconds, ip)
}

func loginFailureRedisKey(ip string, windowSeconds int) string {
	return loginFailureKeyPrefix + strconv.Itoa(windowSeconds) + ":" + ip
}

func GetLoginProtectionStats() LoginProtectionStats {
	return LoginProtectionStats{
		FailedCredentials:  loginProtectionCounters.failedCredentials.Load(),
		RateLimited:        loginProtectionCounters.rateLimited.Load(),
		ConcurrencyLimited: loginProtectionCounters.concurrencyLimited.Load(),
		ChallengeRequired:  loginProtectionCounters.challengeRequired.Load(),
		ChallengeRejected:  loginProtectionCounters.challengeRejected.Load(),
		ActiveValidations:  activeLoginValidations.Load(),
	}
}
