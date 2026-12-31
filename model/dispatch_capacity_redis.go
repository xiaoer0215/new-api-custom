package model

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/go-redis/redis/v8"
)

// All keys use one hash tag so this backend remains compatible with a future
// Redis Cluster migration. The configured deployment currently uses standalone
// or Sentinel Redis clients.
const dispatchRedisPrefix = "newapi:dispatch:{capacity}:v1:"

var dispatchRedisLeaseTTL = 24 * time.Hour
var dispatchRedisRenewInterval = 10 * time.Minute

type dispatchRedisLease struct {
	channelState, channelActive, channelQueue string
	poolState, poolActive, poolQueue          string
	hasPool                                   bool
	id                                        string
	startSecond                               int64
	tokens                                    int64
	channelLimit, poolLimit                   operation_setting.DispatchLimit
	channelGeneration, poolGeneration         uint64
	recovery                                  bool
	cooldown                                  time.Duration
	recoverySuccess                           int
	context                                   context.Context
	cancel                                    context.CancelFunc
	renewStop                                 chan struct{}
	renewDone                                 chan struct{}
}

func dispatchRedisPair(p *operation_setting.DispatchPolicy, channelID int) (*dispatchRedisLease, operation_setting.DispatchLimit, operation_setting.DispatchLimit) {
	channelLimit := p.Channels[strconv.Itoa(channelID)]
	poolLimit := operation_setting.DispatchLimit{}
	poolName := ""
	if p.PoolEnabled && channelLimit.Pool != "" {
		if limit, ok := p.Pools[channelLimit.Pool]; ok {
			poolName, poolLimit = channelLimit.Pool, limit
		}
	}
	if !p.CapacityEnabled {
		channelLimit = operation_setting.DispatchLimit{}
	}
	channelKey := dispatchRedisPrefix + "channel:" + strconv.Itoa(channelID)
	channelActive := dispatchRedisPrefix + "active:channel:" + strconv.Itoa(channelID)
	channelQueue := dispatchRedisPrefix + "queue:channel:" + strconv.Itoa(channelID)
	poolKey, poolActive, poolQueue := channelKey, channelActive, channelQueue
	hasPool := poolName != ""
	if hasPool {
		digest := sha256.Sum256([]byte(poolName))
		name := hex.EncodeToString(digest[:16])
		poolKey = dispatchRedisPrefix + "pool:" + name
		poolActive = dispatchRedisPrefix + "active:pool:" + name
		poolQueue = dispatchRedisPrefix + "queue:pool:" + name
	}
	return &dispatchRedisLease{
		channelState: channelKey, channelActive: channelActive, channelQueue: channelQueue,
		poolState: poolKey, poolActive: poolActive, poolQueue: poolQueue, hasPool: hasPool,
		channelLimit: channelLimit, poolLimit: poolLimit, recovery: p.RecoveryEnabled,
		cooldown:        time.Duration(p.CooldownSeconds) * time.Second,
		recoverySuccess: max(1, p.RecoverySuccess),
	}, channelLimit, poolLimit
}

const dispatchRedisCleanupLua = `
local function cleanupWindow(state, nowSec)
  local requests = tonumber(redis.call('HGET', state, 'requests') or '0')
  local tokens = tonumber(redis.call('HGET', state, 'tokens') or '0')
  local changed = false
  for i = 0, 60 do
    local field = 'b:' .. i .. ':s'
    local second = tonumber(redis.call('HGET', state, field) or '0')
    if second > 0 and second <= nowSec - 60 then
      requests = requests - tonumber(redis.call('HGET', state, 'b:' .. i .. ':r') or '0')
      tokens = tokens - tonumber(redis.call('HGET', state, 'b:' .. i .. ':t') or '0')
      redis.call('HDEL', state, field, 'b:' .. i .. ':r', 'b:' .. i .. ':t')
      changed = true
    end
  end
  if changed then
    redis.call('HSET', state, 'requests', math.max(0, requests), 'tokens', math.max(0, tokens))
  end
end

local function cleanQueue(state, queue, nowMs)
  local members = redis.call('ZRANGE', queue, 0, -1)
  for _, id in ipairs(members) do
    local expires = tonumber(redis.call('HGET', state, 'q:' .. id) or '0')
    if expires <= nowMs then
      redis.call('ZREM', queue, id)
      redis.call('HDEL', state, 'q:' .. id)
    end
  end
end

`

const dispatchRedisAdmissionLua = dispatchRedisCleanupLua + `
local function effectiveConcurrency(limit, recovery, step)
  if not recovery or step <= 0 then return limit end
  if limit == 0 then return 2 ^ (step - 1) end
  local percentages = {0, 10, 30, 60}
  return math.max(1, math.floor(limit * (percentages[step] or 60) / 100))
end

local function evaluate(state, active, concurrency, rpm, tpm, reserveTokens, recovery, cooldownEnabled, nowMs)
  local step = tonumber(redis.call('HGET', state, 'step') or '0')
  local generation = tonumber(redis.call('HGET', state, 'generation') or '0')
  local untilMs = tonumber(redis.call('HGET', state, 'until') or '0')
  if cooldownEnabled and untilMs > nowMs then return 4, 1, generation end
  local requests = tonumber(redis.call('HGET', state, 'requests') or '0')
  local tokens = tonumber(redis.call('HGET', state, 'tokens') or '0')
  local inFlight = tonumber(redis.call('ZCARD', active))
  local load = -1
  if rpm > 0 then
    if requests >= rpm then return 1, 1, generation end
    load = requests / rpm
  end
  if tpm > 0 then
    if tokens >= tpm or reserveTokens > tpm - tokens then return 2, 1, generation end
    load = math.max(load, tokens / tpm)
  end
  local effective = effectiveConcurrency(concurrency, recovery, step)
  if effective > 0 then
    if inFlight >= effective then return 3, 1, generation end
    load = math.max(load, inFlight / effective)
  end
  return 0, load, generation
end

local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local nowSec = math.floor(nowMs / 1000)
local hasPool = tonumber(ARGV[7]) == 1
local recovery = tonumber(ARGV[11]) == 1
local state1, active1, queue1 = KEYS[1], KEYS[2], KEYS[3]
local state2, active2, queue2 = KEYS[4], KEYS[5], KEYS[6]
redis.call('ZREMRANGEBYSCORE', active1, '-inf', nowMs)
cleanupWindow(state1, nowSec)
cleanQueue(state1, queue1, nowMs)
if hasPool then
  redis.call('ZREMRANGEBYSCORE', active2, '-inf', nowMs)
  cleanupWindow(state2, nowSec)
  cleanQueue(state2, queue2, nowMs)
end

local code1, load1, generation1 = evaluate(state1, active1, tonumber(ARGV[4]), tonumber(ARGV[5]), tonumber(ARGV[6]), tonumber(ARGV[3]), recovery, recovery, nowMs)
local code2, load2, generation2 = 0, -1, 0
if hasPool then
  code2, load2, generation2 = evaluate(state2, active2, tonumber(ARGV[8]), tonumber(ARGV[9]), tonumber(ARGV[10]), tonumber(ARGV[3]), recovery, true, nowMs)
  if code2 ~= 0 then code2 = code2 + 4 end
end
local code = code1
if code1 ~= 0 and code1 ~= 3 then
  code = code1
elseif code2 ~= 0 then
  code = code2
elseif code1 ~= 0 then
  code = code1
end
-- Redis truncates Lua numbers to integers in RESP replies. Ranking needs
-- the fractional utilization of both resources, including the shared pool.
if ARGV[1] == 'check' then
  local waiting = math.max(redis.call('ZCARD', queue1), hasPool and redis.call('ZCARD', queue2) or 0)
  return {code, tostring(load1), tostring(load2), nowSec, generation1, generation2, waiting}
end

local waitEnabled = tonumber(ARGV[12]) == 1
local waiting = tonumber(ARGV[13]) == 1
local queueSize = tonumber(ARGV[14])
local waitMs = tonumber(ARGV[15])
local leaseId = ARGV[2]
local queue1Size = tonumber(redis.call('ZCARD', queue1))
local queue2Size = hasPool and tonumber(redis.call('ZCARD', queue2)) or 0
local queueExists = queue1Size > 0 or queue2Size > 0
if code == 0 and queueExists and not waiting then code = queue2Size > 0 and 7 or 3 end

-- A queued request only waits for concurrency. RPM, TPM, and cooldown limits
-- cannot become available through queue position, so fail immediately and
-- remove its ticket when one of those conditions appears while it is waiting.
if waiting and code ~= 0 and code ~= 3 and code ~= 7 then
  redis.call('ZREM', queue1, leaseId)
  redis.call('HDEL', state1, 'q:' .. leaseId)
  if hasPool then redis.call('ZREM', queue2, leaseId); redis.call('HDEL', state2, 'q:' .. leaseId) end
  return {code, load1, load2, nowSec, generation1, generation2}
end

if waitEnabled and (code == 3 or code == 7 or waiting) then
  if not waiting then
    if queue1Size >= queueSize or hasPool and queue2Size >= queueSize then
      return {9, load1, load2, nowSec, generation1, generation2}
    end
    local ticket = redis.call('INCR', KEYS[7])
    redis.call('ZADD', queue1, ticket, leaseId)
    redis.call('HSET', state1, 'q:' .. leaseId, nowMs + waitMs)
    redis.call('PEXPIRE', state1, tonumber(ARGV[17]))
    redis.call('PEXPIRE', queue1, tonumber(ARGV[17]))
    if hasPool then
      redis.call('ZADD', queue2, ticket, leaseId)
      redis.call('HSET', state2, 'q:' .. leaseId, nowMs + waitMs)
      redis.call('PEXPIRE', state2, tonumber(ARGV[17]))
      redis.call('PEXPIRE', queue2, tonumber(ARGV[17]))
    end
  elseif redis.call('ZSCORE', queue1, leaseId) == false or hasPool and redis.call('ZSCORE', queue2, leaseId) == false then
    return {11, load1, load2, nowSec, generation1, generation2}
  end
  local head1 = redis.call('ZRANGE', queue1, 0, 0)
  local head2 = hasPool and redis.call('ZRANGE', queue2, 0, 0) or head1
  if #head1 == 0 or head1[1] ~= leaseId or #head2 == 0 or head2[1] ~= leaseId or code ~= 0 then
    return {10, load1, load2, nowSec, generation1, generation2}
  end
elseif code ~= 0 then
  return {code, load1, load2, nowSec, generation1, generation2}
end

local index = nowSec % 61
local second1 = tonumber(redis.call('HGET', state1, 'b:' .. index .. ':s') or '0')
if second1 ~= nowSec then redis.call('HSET', state1, 'b:' .. index .. ':s', nowSec, 'b:' .. index .. ':r', 0, 'b:' .. index .. ':t', 0) end
redis.call('HINCRBY', state1, 'b:' .. index .. ':r', 1)
redis.call('HINCRBY', state1, 'b:' .. index .. ':t', tonumber(ARGV[3]))
redis.call('HINCRBY', state1, 'requests', 1)
redis.call('HINCRBY', state1, 'tokens', tonumber(ARGV[3]))
redis.call('ZADD', active1, nowMs + tonumber(ARGV[16]), leaseId)
redis.call('PEXPIRE', state1, tonumber(ARGV[17]))
redis.call('PEXPIRE', active1, tonumber(ARGV[17]))
if hasPool then
  local second2 = tonumber(redis.call('HGET', state2, 'b:' .. index .. ':s') or '0')
  if second2 ~= nowSec then redis.call('HSET', state2, 'b:' .. index .. ':s', nowSec, 'b:' .. index .. ':r', 0, 'b:' .. index .. ':t', 0) end
  redis.call('HINCRBY', state2, 'b:' .. index .. ':r', 1)
  redis.call('HINCRBY', state2, 'b:' .. index .. ':t', tonumber(ARGV[3]))
  redis.call('HINCRBY', state2, 'requests', 1)
  redis.call('HINCRBY', state2, 'tokens', tonumber(ARGV[3]))
  redis.call('ZADD', active2, nowMs + tonumber(ARGV[16]), leaseId)
  redis.call('PEXPIRE', state2, tonumber(ARGV[17]))
  redis.call('PEXPIRE', active2, tonumber(ARGV[17]))
end
if waiting then
  redis.call('ZREM', queue1, leaseId)
  redis.call('HDEL', state1, 'q:' .. leaseId)
  if hasPool then redis.call('ZREM', queue2, leaseId); redis.call('HDEL', state2, 'q:' .. leaseId) end
end
return {0, load1, load2, nowSec, generation1, generation2}
`

func dispatchRedisKeys(r *dispatchRedisLease) []string {
	return []string{r.channelState, r.channelActive, r.channelQueue, r.poolState, r.poolActive, r.poolQueue, dispatchRedisPrefix + "queue-sequence"}
}

func dispatchRedisEval(ctx context.Context, script string, keys []string, args ...any) ([]interface{}, error) {
	if !common.RedisEnabled || common.RDB == nil {
		return nil, fmt.Errorf("Redis dispatch state is unavailable")
	}
	if ctx == nil {
		ctx = context.Background()
	}
	result, err := common.RDB.Eval(ctx, script, keys, args...).Result()
	if err != nil {
		return nil, err
	}
	values, ok := result.([]interface{})
	if !ok {
		return nil, fmt.Errorf("unexpected Redis dispatch response %T", result)
	}
	return values, nil
}

func dispatchRedisInt(value interface{}) int64 {
	switch n := value.(type) {
	case int64:
		return n
	case int:
		return int64(n)
	case string:
		parsed, _ := strconv.ParseInt(n, 10, 64)
		return parsed
	case []byte:
		parsed, _ := strconv.ParseInt(string(n), 10, 64)
		return parsed
	default:
		return 0
	}
}

func dispatchRedisFloat(value interface{}) float64 {
	switch n := value.(type) {
	case int64:
		return float64(n)
	case int:
		return float64(n)
	case float64:
		return n
	case string:
		parsed, _ := strconv.ParseFloat(n, 64)
		return parsed
	case []byte:
		parsed, _ := strconv.ParseFloat(string(n), 64)
		return parsed
	default:
		return 0
	}
}

func dispatchRedisReason(code int64) string {
	switch code {
	case 1:
		return "rpm"
	case 2:
		return "tpm"
	case 3:
		return "concurrency"
	case 4:
		return "cooldown"
	case 5:
		return "pool_rpm"
	case 6:
		return "pool_tpm"
	case 7:
		return "pool_concurrency"
	case 8:
		return "pool_cooldown"
	case 9:
		return "queue_full"
	case 10:
		return "queue_wait"
	case 11:
		return "queue_timeout"
	default:
		return ""
	}
}

func dispatchRedisStateAvailable() bool {
	return common.RedisEnabled && common.RDB != nil
}

func dispatchRedisHint(p *operation_setting.DispatchPolicy, channelID, reserveTokens int) (float64, string) {
	if !dispatchRedisStateAvailable() {
		return -1, "shared_state_unavailable"
	}
	r, _, _ := dispatchRedisPair(p, channelID)
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	values, err := dispatchRedisEval(ctx, dispatchRedisAdmissionLua, dispatchRedisKeys(r),
		"check", "", int64(min(math.MaxInt32, max(0, reserveTokens))),
		r.channelLimit.Concurrency, r.channelLimit.RPM, r.channelLimit.TPM, boolInt(r.hasPool),
		r.poolLimit.Concurrency, r.poolLimit.RPM, r.poolLimit.TPM, boolInt(p.RecoveryEnabled),
		0, 0, p.QueueSize, p.WaitMs, dispatchRedisLeaseTTL.Milliseconds(), dispatchCapacityStateTTL.Milliseconds())
	if err != nil || len(values) != 7 {
		return -1, "shared_state_unavailable"
	}
	code := dispatchRedisInt(values[0])
	if code != 0 {
		return 1, dispatchRedisReason(code)
	}
	return max(dispatchRedisFloat(values[1]), dispatchRedisFloat(values[2])), ""
}

func dispatchRedisHintsBatch(p *operation_setting.DispatchPolicy, channelIDs []int, reserveTokens int) map[int]dispatchAvailability {
	result := make(map[int]dispatchAvailability, len(channelIDs))
	if !dispatchRedisStateAvailable() {
		for _, id := range channelIDs {
			result[id] = dispatchAvailability{load: -1, reason: "shared_state_unavailable"}
		}
		return result
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	pipe := common.RDB.Pipeline()
	commands := make(map[int]*redis.Cmd, len(channelIDs))
	for _, id := range channelIDs {
		if id <= 0 {
			result[id] = dispatchAvailability{load: -1}
			continue
		}
		r, _, _ := dispatchRedisPair(p, id)
		commands[id] = pipe.Eval(ctx, dispatchRedisAdmissionLua, dispatchRedisKeys(r),
			"check", "", int64(min(math.MaxInt32, max(0, reserveTokens))),
			r.channelLimit.Concurrency, r.channelLimit.RPM, r.channelLimit.TPM, boolInt(r.hasPool),
			r.poolLimit.Concurrency, r.poolLimit.RPM, r.poolLimit.TPM, boolInt(p.RecoveryEnabled),
			0, 0, p.QueueSize, p.WaitMs, dispatchRedisLeaseTTL.Milliseconds(), dispatchCapacityStateTTL.Milliseconds())
	}
	_, pipelineErr := pipe.Exec(ctx)
	_ = pipe.Close()
	for id, command := range commands {
		value, err := command.Result()
		values, ok := value.([]interface{})
		if err != nil || !ok || len(values) != 7 {
			result[id] = dispatchAvailability{load: -1, reason: "shared_state_unavailable"}
			continue
		}
		code := dispatchRedisInt(values[0])
		if code != 0 {
			result[id] = dispatchAvailability{load: 1, reason: dispatchRedisReason(code)}
			continue
		}
		result[id] = dispatchAvailability{load: max(dispatchRedisFloat(values[1]), dispatchRedisFloat(values[2])), waiting: int(dispatchRedisInt(values[6]))}
	}
	if pipelineErr != nil && len(commands) == 0 {
		for _, id := range channelIDs {
			if _, exists := result[id]; !exists {
				result[id] = dispatchAvailability{load: -1, reason: "shared_state_unavailable"}
			}
		}
	}
	return result
}

func acquireDispatchCapacityRedis(ctx context.Context, p *operation_setting.DispatchPolicy, channelID, reserveTokens int, wait bool) (*DispatchLease, string) {
	if !dispatchRedisStateAvailable() {
		return nil, "shared_state_unavailable"
	}
	if ctx == nil {
		ctx = context.Background()
	}
	r, _, _ := dispatchRedisPair(p, channelID)
	r.id = common.GetUUID()
	r.tokens = int64(min(math.MaxInt32, max(0, reserveTokens)))
	waitEnabled := wait && p.QueueEnabled && p.WaitMs > 0 && p.QueueSize > 0
	deadline := time.Now().Add(time.Duration(p.WaitMs) * time.Millisecond)
	waiting := false
	for {
		if err := ctx.Err(); err != nil {
			dispatchRedisRemoveWaiter(context.Background(), r)
			return nil, "canceled"
		}
		if waiting && !time.Now().Before(deadline) {
			dispatchRedisRemoveWaiter(context.Background(), r)
			return nil, "queue_timeout"
		}
		values, err := dispatchRedisEval(ctx, dispatchRedisAdmissionLua, dispatchRedisKeys(r),
			"acquire", r.id, r.tokens, r.channelLimit.Concurrency, r.channelLimit.RPM, r.channelLimit.TPM, boolInt(r.hasPool),
			r.poolLimit.Concurrency, r.poolLimit.RPM, r.poolLimit.TPM, boolInt(p.RecoveryEnabled),
			boolInt(waitEnabled), boolInt(waiting), p.QueueSize, p.WaitMs,
			dispatchRedisLeaseTTL.Milliseconds(), dispatchCapacityStateTTL.Milliseconds())
		if err != nil || len(values) != 6 {
			dispatchRedisRemoveWaiter(context.Background(), r)
			return nil, "shared_state_unavailable"
		}
		code := dispatchRedisInt(values[0])
		if code == 10 {
			waiting = true
			select {
			case <-ctx.Done():
			case <-time.After(40 * time.Millisecond):
			}
			continue
		}
		if code != 0 {
			dispatchRedisRemoveWaiter(context.Background(), r)
			return nil, dispatchRedisReason(code)
		}
		r.startSecond = dispatchRedisInt(values[3])
		r.channelGeneration = uint64(dispatchRedisInt(values[4]))
		r.poolGeneration = uint64(dispatchRedisInt(values[5]))
		startDispatchRedisLeaseRenewal(r, ctx)
		return &DispatchLease{redisState: r}, ""
	}
}

func dispatchRedisRemoveWaiter(ctx context.Context, r *dispatchRedisLease) {
	if r == nil || !dispatchRedisStateAvailable() {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	values, err := dispatchRedisEval(ctx, dispatchRedisRemoveQueueLua, dispatchRedisKeys(r), r.id, boolInt(r.hasPool))
	if err != nil || len(values) != 1 {
		common.SysError(common.LogText("failed to remove shared dispatch waiter: %v", err))
	}
}

const dispatchRedisRemoveQueueLua = `
redis.call('ZREM', KEYS[3], ARGV[1])
redis.call('HDEL', KEYS[1], 'q:' .. ARGV[1])
if tonumber(ARGV[2]) == 1 then redis.call('ZREM', KEYS[6], ARGV[1]); redis.call('HDEL', KEYS[4], 'q:' .. ARGV[1]) end
return {0}
`

const dispatchRedisRenewLua = `
local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local expiresAt = nowMs + tonumber(ARGV[2])
if redis.call('ZSCORE', KEYS[2], ARGV[1]) == false then return {1} end
if tonumber(ARGV[3]) == 1 and redis.call('ZSCORE', KEYS[4], ARGV[1]) == false then return {1} end
redis.call('ZADD', KEYS[2], expiresAt, ARGV[1])
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[4]))
redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[4]))
if tonumber(ARGV[3]) == 1 then
  redis.call('ZADD', KEYS[4], expiresAt, ARGV[1])
  redis.call('PEXPIRE', KEYS[3], tonumber(ARGV[4]))
  redis.call('PEXPIRE', KEYS[4], tonumber(ARGV[4]))
end
return {0}
`

func renewDispatchRedisLease(r *dispatchRedisLease) error {
	if r == nil || !dispatchRedisStateAvailable() {
		return fmt.Errorf("dispatch shared Redis state is unavailable")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	values, err := dispatchRedisEval(ctx, dispatchRedisRenewLua,
		[]string{r.channelState, r.channelActive, r.poolState, r.poolActive},
		r.id, dispatchRedisLeaseTTL.Milliseconds(), boolInt(r.hasPool), dispatchCapacityStateTTL.Milliseconds())
	if err != nil {
		return err
	}
	if len(values) != 1 || dispatchRedisInt(values[0]) != 0 {
		return fmt.Errorf("dispatch Redis lease no longer exists")
	}
	return nil
}

func startDispatchRedisLeaseRenewal(r *dispatchRedisLease, parent context.Context) {
	if r == nil || parent == nil {
		return
	}
	leaseContext, leaseCancel := context.WithCancel(parent)
	r.context, r.cancel = leaseContext, leaseCancel
	r.renewStop = make(chan struct{})
	r.renewDone = make(chan struct{})
	go func() {
		defer close(r.renewDone)
		ticker := time.NewTicker(dispatchRedisRenewInterval)
		defer ticker.Stop()
		for {
			select {
			case <-r.renewStop:
				return
			case <-parent.Done():
				leaseCancel()
				return
			case <-ticker.C:
				if err := renewDispatchRedisLease(r); err != nil {
					common.SysError(common.LogText("dispatch lease renewal failed, canceling request: %v", err))
					leaseCancel()
					return
				}
			}
		}
	}()
}

func stopDispatchRedisLeaseRenewal(r *dispatchRedisLease) {
	if r == nil {
		return
	}
	if r.renewStop != nil {
		close(r.renewStop)
		<-r.renewDone
	}
	if r.cancel != nil {
		r.cancel()
	}
}

func reestimateDispatchCapacityRedis(r *dispatchRedisLease, tokens int64) string {
	if r == nil || !dispatchRedisStateAvailable() {
		return "shared_state_unavailable"
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	values, err := dispatchRedisEval(ctx, dispatchRedisReestimateLua,
		[]string{r.channelState, r.channelActive, r.poolState, r.poolActive},
		r.id, r.startSecond, r.tokens, tokens, r.channelLimit.TPM, r.poolLimit.TPM, boolInt(r.hasPool))
	if err != nil || len(values) != 1 {
		return "shared_state_unavailable"
	}
	reason, success := dispatchRedisReestimateOutcome(values[0])
	if success {
		r.tokens = tokens
	}
	return reason
}

func dispatchRedisReestimateOutcome(value interface{}) (string, bool) {
	code, ok := value.(int64)
	if !ok {
		return "shared_state_unavailable", false
	}
	switch code {
	case 0:
		return "", true
	case 1:
		return "queue_timeout", false
	case 2:
		return "tpm", false
	case 3:
		return "pool_tpm", false
	default:
		return "shared_state_unavailable", false
	}
}

const dispatchRedisReestimateLua = `
local function cleanup(state, nowSec)
  local requests = tonumber(redis.call('HGET', state, 'requests') or '0')
  local tokens = tonumber(redis.call('HGET', state, 'tokens') or '0')
  for i = 0, 60 do
    local second = tonumber(redis.call('HGET', state, 'b:' .. i .. ':s') or '0')
    if second > 0 and second <= nowSec - 60 then
      requests = requests - tonumber(redis.call('HGET', state, 'b:' .. i .. ':r') or '0')
      tokens = tokens - tonumber(redis.call('HGET', state, 'b:' .. i .. ':t') or '0')
      redis.call('HDEL', state, 'b:' .. i .. ':s', 'b:' .. i .. ':r', 'b:' .. i .. ':t')
    end
  end
  redis.call('HSET', state, 'requests', math.max(0, requests), 'tokens', math.max(0, tokens))
end
local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local nowSec = math.floor(nowMs / 1000)
cleanup(KEYS[1], nowSec)
local hasPool = tonumber(ARGV[7]) == 1
if hasPool then cleanup(KEYS[3], nowSec) end
local id, startSec = ARGV[1], tonumber(ARGV[2])
local index = startSec % 61
if redis.call('ZSCORE', KEYS[2], id) == false or tonumber(redis.call('HGET', KEYS[1], 'b:' .. index .. ':s') or '0') ~= startSec then return {1} end
if hasPool and (redis.call('ZSCORE', KEYS[4], id) == false or tonumber(redis.call('HGET', KEYS[3], 'b:' .. index .. ':s') or '0') ~= startSec) then return {1} end
local delta = tonumber(ARGV[4]) - tonumber(ARGV[3])
if delta > 0 and tonumber(ARGV[5]) > 0 and tonumber(redis.call('HGET', KEYS[1], 'tokens') or '0') + delta > tonumber(ARGV[5]) then return {2} end
if hasPool and delta > 0 and tonumber(ARGV[6]) > 0 and tonumber(redis.call('HGET', KEYS[3], 'tokens') or '0') + delta > tonumber(ARGV[6]) then return {3} end
if delta ~= 0 then
  redis.call('HINCRBY', KEYS[1], 'b:' .. index .. ':t', delta)
  redis.call('HINCRBY', KEYS[1], 'tokens', delta)
  if hasPool then redis.call('HINCRBY', KEYS[3], 'b:' .. index .. ':t', delta); redis.call('HINCRBY', KEYS[3], 'tokens', delta) end
end
return {0}
`

func finishDispatchCapacityRedis(r *dispatchRedisLease, actualTokens int, outcome string) {
	stopDispatchRedisLeaseRenewal(r)
	if r == nil || !dispatchRedisStateAvailable() {
		common.SysError("dispatch shared state unavailable while finishing a lease")
		return
	}
	actual := int64(actualTokens)
	if actual > math.MaxInt32 {
		actual = math.MaxInt32
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	values, err := dispatchRedisEval(ctx, dispatchRedisFinishLua,
		[]string{r.channelState, r.channelActive, r.poolState, r.poolActive},
		r.id, r.startSecond, r.tokens, actual, outcome, boolInt(r.recovery), r.recoverySuccess,
		int(r.cooldown/time.Second), r.channelGeneration, r.poolGeneration, boolInt(r.hasPool), dispatchCapacityStateTTL.Milliseconds())
	if err != nil || len(values) != 1 {
		common.SysError(common.LogText("failed to finish shared dispatch lease: %v", err))
	}
}

const dispatchRedisFinishLua = `
local function cleanup(state, active, nowSec, nowMs)
  redis.call('ZREMRANGEBYSCORE', active, '-inf', nowMs)
  local requests = tonumber(redis.call('HGET', state, 'requests') or '0')
  local tokens = tonumber(redis.call('HGET', state, 'tokens') or '0')
  for i = 0, 60 do
    local second = tonumber(redis.call('HGET', state, 'b:' .. i .. ':s') or '0')
    if second > 0 and second <= nowSec - 60 then
      requests = requests - tonumber(redis.call('HGET', state, 'b:' .. i .. ':r') or '0')
      tokens = tokens - tonumber(redis.call('HGET', state, 'b:' .. i .. ':t') or '0')
      redis.call('HDEL', state, 'b:' .. i .. ':s', 'b:' .. i .. ':r', 'b:' .. i .. ':t')
    end
  end
  redis.call('HSET', state, 'requests', math.max(0, requests), 'tokens', math.max(0, tokens))
end
local function finishOne(state, active, id, startSec, reserved, actual, outcome, recovery, threshold, cooldownSeconds, generation, nowMs, nowSec, stateTTL)
  if redis.call('ZREM', active, id) == 0 then return end
  redis.call('PEXPIRE', state, stateTTL)
  redis.call('PEXPIRE', active, stateTTL)
  local index = startSec % 61
  local bucketSecond = tonumber(redis.call('HGET', state, 'b:' .. index .. ':s') or '0')
  if bucketSecond == startSec then
    if outcome == 'cancel' then
      redis.call('HINCRBY', state, 'b:' .. index .. ':r', -1)
      redis.call('HINCRBY', state, 'requests', -1)
      actual = 0
    end
    if actual >= 0 then
      local delta = actual - reserved
      redis.call('HINCRBY', state, 'b:' .. index .. ':t', delta)
      redis.call('HINCRBY', state, 'tokens', delta)
    end
  elseif actual > 0 and outcome ~= 'cancel' then
    local currentIndex = nowSec % 61
    local currentSecond = tonumber(redis.call('HGET', state, 'b:' .. currentIndex .. ':s') or '0')
    if currentSecond ~= nowSec then redis.call('HSET', state, 'b:' .. currentIndex .. ':s', nowSec, 'b:' .. currentIndex .. ':r', 0, 'b:' .. currentIndex .. ':t', 0) end
    redis.call('HINCRBY', state, 'b:' .. currentIndex .. ':t', actual)
    redis.call('HINCRBY', state, 'tokens', actual)
  end
  if not recovery or tonumber(redis.call('HGET', state, 'generation') or '0') ~= generation then return end
  local step = tonumber(redis.call('HGET', state, 'step') or '0')
  local untilMs = tonumber(redis.call('HGET', state, 'until') or '0')
  if step <= 0 or nowMs < untilMs then return end
  if outcome == 'failure' then
    redis.call('HSET', state, 'until', nowMs + cooldownSeconds * 1000, 'step', 1, 'successes', 0)
    redis.call('HINCRBY', state, 'generation', 1)
  elseif outcome == 'success' then
    local successes = redis.call('HINCRBY', state, 'successes', 1)
    if successes >= threshold then
      local percentages = {0, 10, 30, 60}
      local oldPercentage = step == 1 and 0 or percentages[step] or 60
      local nextStep = step + 1
      while nextStep <= 4 and (percentages[nextStep] or 60) <= oldPercentage do nextStep = nextStep + 1 end
      if nextStep > 4 then nextStep = 0 end
      redis.call('HSET', state, 'step', nextStep, 'successes', 0)
      redis.call('HINCRBY', state, 'generation', 1)
    end
  end
end
local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local nowSec = math.floor(nowMs / 1000)
local hasPool = tonumber(ARGV[11]) == 1
cleanup(KEYS[1], KEYS[2], nowSec, nowMs)
if hasPool then cleanup(KEYS[3], KEYS[4], nowSec, nowMs) end
finishOne(KEYS[1], KEYS[2], ARGV[1], tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4]), ARGV[5], tonumber(ARGV[6]) == 1, tonumber(ARGV[7]), tonumber(ARGV[8]), tonumber(ARGV[9]), nowMs, nowSec, tonumber(ARGV[12]))
if hasPool then finishOne(KEYS[3], KEYS[4], ARGV[1], tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4]), ARGV[5], tonumber(ARGV[6]) == 1, tonumber(ARGV[7]), tonumber(ARGV[8]), tonumber(ARGV[10]), nowMs, nowSec, tonumber(ARGV[12])) end
return {0}
`

func cooldownDispatchCapacityRedis(p *operation_setting.DispatchPolicy, channelID int, shared bool) {
	if !dispatchRedisStateAvailable() {
		common.SysError("dispatch shared state unavailable while setting cooldown")
		return
	}
	r, _, _ := dispatchRedisPair(p, channelID)
	state := r.channelState
	if shared && r.hasPool {
		state = r.poolState
	}
	step := 0
	if p.RecoveryEnabled {
		step = 1
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_, err := dispatchRedisEval(ctx, dispatchRedisCooldownLua, []string{state}, p.CooldownSeconds, step, dispatchCapacityStateTTL.Milliseconds())
	if err != nil {
		common.SysError(common.LogText("failed to set shared dispatch cooldown: %v", err))
	}
}

const dispatchRedisCooldownLua = `
local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
redis.call('HSET', KEYS[1], 'until', nowMs + tonumber(ARGV[1]) * 1000, 'successes', 0, 'step', tonumber(ARGV[2]))
redis.call('HINCRBY', KEYS[1], 'generation', 1)
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[3]))
return {0}
`

// Use the same server clock and expiration rules as admission, even when there
// has been no traffic since the last snapshot. Never extend a resource's TTL.
const dispatchRedisSnapshotLua = dispatchRedisCleanupLua + `
local state, active, queue = KEYS[1], KEYS[2], KEYS[3]
local now = redis.call('TIME')
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', active, '-inf', nowMs)
if redis.call('EXISTS', state) == 1 then cleanupWindow(state, tonumber(now[1])) end
cleanQueue(state, queue, nowMs)
local requests = tonumber(redis.call('HGET', state, 'requests') or '0')
local tokens = tonumber(redis.call('HGET', state, 'tokens') or '0')
local untilMs = tonumber(redis.call('HGET', state, 'until') or '0')
local step = tonumber(redis.call('HGET', state, 'step') or '0')
return {redis.call('ZCARD', active), redis.call('ZCARD', queue), requests, tokens, untilMs > nowMs and untilMs or 0, step}
`

func dispatchRedisCapacitySnapshot(p *operation_setting.DispatchPolicy) map[string]DispatchCapacityStatus {
	result := make(map[string]DispatchCapacityStatus, len(p.Channels))
	if !dispatchRedisStateAvailable() {
		for id := range p.Channels {
			result[id] = DispatchCapacityStatus{StateAvailable: false}
		}
		return result
	}
	reads := make(map[string]*redis.Cmd, len(p.Channels)*2)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, err := common.RDB.Pipelined(ctx, func(pipe redis.Pipeliner) error {
		for rawID := range p.Channels {
			channelID, parseErr := strconv.Atoi(rawID)
			if parseErr != nil || channelID <= 0 {
				continue
			}
			r, _, _ := dispatchRedisPair(p, channelID)
			for _, resource := range []struct{ state, active, queue string }{
				{r.channelState, r.channelActive, r.channelQueue},
				{r.poolState, r.poolActive, r.poolQueue},
			} {
				if _, exists := reads[resource.state]; exists {
					continue
				}
				reads[resource.state] = pipe.Eval(ctx, dispatchRedisSnapshotLua, []string{resource.state, resource.active, resource.queue})
			}
		}
		return nil
	})
	if err != nil {
		for id := range p.Channels {
			result[id] = DispatchCapacityStatus{StateAvailable: false}
		}
		return result
	}
	for rawID := range p.Channels {
		channelID, parseErr := strconv.Atoi(rawID)
		if parseErr != nil || channelID <= 0 {
			continue
		}
		r, channelLimit, poolLimit := dispatchRedisPair(p, channelID)
		channelState, channelWaiting, ok := readDispatchRedisState(reads[r.channelState])
		if !ok {
			result[rawID] = DispatchCapacityStatus{StateAvailable: false}
			continue
		}
		row := DispatchCapacityStatus{StateAvailable: true, EffectiveConcurrency: capacityResource{state: channelState, limit: channelLimit}.concurrency(p.RecoveryEnabled)}
		row.InFlight, row.Waiting, row.RPM, row.TPM = channelState.inFlight, channelWaiting, channelState.window.requests, channelState.window.tokens
		if p.RecoveryEnabled && !channelState.until.IsZero() {
			row.CooldownUntil = channelState.until.Unix()
		}
		if r.hasPool {
			poolState, poolWaiting, poolOK := readDispatchRedisState(reads[r.poolState])
			if !poolOK {
				row.StateAvailable = false
			} else {
				row.PoolInFlight, row.PoolRPM, row.PoolTPM = poolState.inFlight, poolState.window.requests, poolState.window.tokens
				row.Waiting = max(row.Waiting, poolWaiting)
				if n := (capacityResource{state: poolState, limit: poolLimit}).concurrency(p.RecoveryEnabled); n > 0 && (row.EffectiveConcurrency == 0 || n < row.EffectiveConcurrency) {
					row.EffectiveConcurrency = n
				}
				if !poolState.until.IsZero() {
					row.CooldownUntil = max(row.CooldownUntil, poolState.until.Unix())
				}
			}
		}
		if row.CooldownUntil != 0 {
			row.EffectiveConcurrency = 0
		}
		result[rawID] = row
	}
	return result
}

func readDispatchRedisState(row *redis.Cmd) (*capacityState, int, bool) {
	if row == nil {
		return nil, 0, false
	}
	values, err := row.Int64Slice()
	if err != nil || len(values) != 6 || values[5] < 0 || values[5] > 4 {
		return nil, 0, false
	}
	state := &capacityState{
		inFlight: int(values[0]),
		window:   capacityWindow{requests: int(values[2]), tokens: values[3]},
		step:     int(values[5]),
	}
	if values[4] > 0 {
		state.until = time.UnixMilli(values[4])
	}
	return state, int(values[1]), true
}

func boolInt(value bool) int {
	if value {
		return 1
	}
	return 0
}
