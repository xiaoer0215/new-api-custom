package middleware

import (
	"net/http"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

// defaultRestrictedMessage is the API-facing wording returned when an account
// has been restricted by platform risk control. API callers always receive the
// English variant regardless of the site language, per product requirement.
const defaultRestrictedMessage = "Your account has been flagged by platform risk control, so some features are temporarily suspended. Please contact customer support for assistance."

// defaultLimitMessage is returned when a request exceeds the per-user
// concurrency or rate limit. It intentionally avoids disclosing which limit was
// hit so the exact thresholds are not exposed to clients.
const defaultLimitMessage = "Too many concurrent requests for this account. Please retry once your earlier requests complete."

func restrictedMessage(user *model.UserBase) string {
	if user == nil || user.RestrictionMessageEn == "" {
		return defaultRestrictedMessage
	}
	return user.RestrictionMessageEn
}

// UserAccessRestriction blocks every API call for accounts that have been fully
// banned by an administrator. It runs after token authentication so the user id
// is already in the request context.
func UserAccessRestriction() func(c *gin.Context) {
	return func(c *gin.Context) {
		userId := c.GetInt("id")
		if userId == 0 {
			c.Next()
			return
		}
		user, err := model.GetUserCache(userId)
		if err != nil || user == nil {
			// Cache/DB problems must not silently grant access to a banned
			// account, but they also must not break every request. Fail open and
			// let the normal relay path surface the underlying error.
			c.Next()
			return
		}
		if user.AccessRestricted {
			service.RecordGatewayRejection(c, "access_denied", http.StatusForbidden)
			abortWithOpenAiMessage(c, http.StatusForbidden, restrictedMessage(user))
			return
		}
		c.Next()
	}
}

// userSemaphores holds one buffered-channel semaphore per user id. A slot is
// released when the request finishes, so the limit counts in-flight requests
// rather than total requests.
var (
	userSemaphoresMu sync.Mutex
	userSemaphores   = map[int]chan struct{}{}
)

func semaphoreFor(userId int, limit int) chan struct{} {
	userSemaphoresMu.Lock()
	defer userSemaphoresMu.Unlock()
	sem, ok := userSemaphores[userId]
	if !ok || cap(sem) != limit {
		sem = make(chan struct{}, limit)
		userSemaphores[userId] = sem
	}
	return sem
}

// UserConcurrencyLimit caps how many relay requests a single user may have in
// flight at the same time. A limit of 0 means unlimited.
func UserConcurrencyLimit() func(c *gin.Context) {
	return func(c *gin.Context) {
		userId := c.GetInt("id")
		if userId == 0 {
			c.Next()
			return
		}
		user, err := model.GetUserCache(userId)
		if err != nil || user == nil || user.ConcurrencyLimit <= 0 {
			c.Next()
			return
		}
		sem := semaphoreFor(userId, user.ConcurrencyLimit)
		select {
		case sem <- struct{}{}:
			defer func() { <-sem }()
			c.Next()
		default:
			service.RecordGatewayRejection(c, "user_concurrency", http.StatusTooManyRequests)
			abortWithOpenAiMessage(c, http.StatusTooManyRequests, defaultLimitMessage)
		}
	}
}

// UserRateLimitRPM applies a per-user requests-per-minute cap. A limit of 0
// means unlimited.
func UserRateLimitRPM() func(c *gin.Context) {
	return func(c *gin.Context) {
		userId := c.GetInt("id")
		if userId == 0 {
			c.Next()
			return
		}
		user, err := model.GetUserCache(userId)
		if err != nil || user == nil || user.RateLimitRPM <= 0 {
			c.Next()
			return
		}
		key := redisUserRateLimitKey("URL", userId)
		if common.RedisEnabled {
			userRedisRateLimiter(c, user.RateLimitRPM, 60, key)
			if c.IsAborted() && c.Writer.Status() == http.StatusTooManyRequests {
				service.RecordGatewayRejection(c, "user_rpm", http.StatusTooManyRequests)
			}
			return
		}
		inMemoryRateLimiter.Init(common.RateLimitKeyExpirationDuration)
		if !inMemoryRateLimiter.Request(key, user.RateLimitRPM, 60) {
			service.RecordGatewayRejection(c, "user_rpm", http.StatusTooManyRequests)
			writeRateLimited(c, 60)
			return
		}
		c.Next()
	}
}
