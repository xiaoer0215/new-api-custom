package model

import (
	"context"
	"fmt"
	"math"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/go-redis/redis/v8"
)

// Keep one hour of settled wallet charges. Billing pre-authorizations, credit
// adjustments and subscription usage never enter this rolling estimate.
type walletSpendWindow struct {
	buckets [60]struct {
		minute int64
		quota  int64
	}
	last                 int64
	claimed30, claimed10 bool
}

var walletSpend = struct {
	sync.Mutex
	users   map[int]*walletSpendWindow
	sweepAt int64
}{users: make(map[int]*walletSpendWindow)}

type WalletTimeWarning struct {
	Tier       int
	Minutes    int
	RateUSD    float64
	BalanceUSD float64
}

// One bounded hash per active user. Each slot is overwritten on rotation.
// Return window totals rather than transmitting all sixty buckets to Go.
var walletSpendScript = redis.NewScript(`
local minute = tonumber(ARGV[1])
local slot = minute % 60
local prev = tonumber(redis.call('HGET', KEYS[1], slot) or '0')
if prev < minute then
  redis.call('HSET', KEYS[1], slot, minute, slot+60, ARGV[2])
elseif prev == minute then
  redis.call('HINCRBY', KEYS[1], slot+60, ARGV[2])
end
redis.call('EXPIRE', KEYS[1], 3600)
local entries = redis.call('HGETALL', KEYS[1])
local buckets = {}
for i=1,#entries,2 do
  local k = tonumber(entries[i])
  if k then buckets[k]=tonumber(entries[i+1]) end
end
local short,long,count,first = 0,0,0,minute
for key,ts in pairs(buckets) do
  if key and key < 60 and ts <= minute and ts > minute-60 then
    long = long + buckets[key+60]
    count = count + 1
    first = math.min(first,ts)
    if ts > minute-10 then short = short + buckets[key+60] end
  end
end
return {short,long,count,first}
`)

// Only progress to a more urgent tier. A small change in request speed must
// not cause repeated warnings or a later 30-minute warning after 10 minutes.
var walletWarningClaimScript = redis.NewScript(`
if redis.call('HEXISTS', KEYS[1], 'tier10') == 1 then return 0 end
if redis.call('HSETNX', KEYS[1], 'tier' .. ARGV[1], 1) == 0 then return 0 end
redis.call('EXPIRE', KEYS[1], 3600)
return 1
`)

func walletSpendKey(userID int) string { return fmt.Sprintf("wallet_spend:%d", userID) }

// RecordWalletSpend records a successful charge and atomically claims at most
// one newly crossed threshold across concurrent requests.
func RecordWalletSpend(userID, charge, balance int, warn30, warn10 bool, now time.Time) (WalletTimeWarning, error) {
	var none WalletTimeWarning
	if userID <= 0 || charge <= 0 || (!warn30 && !warn10) || common.QuotaPerUnit <= 0 {
		return none, nil
	}
	minute := now.Unix() / 60
	var short, long, count int64
	first := minute
	var local *walletSpendWindow
	if common.RedisEnabled {
		values, err := walletSpendScript.Run(context.Background(), common.RDB, []string{walletSpendKey(userID)}, minute, charge).Int64Slice()
		if err != nil {
			return none, err
		}
		if len(values) != 4 {
			return none, fmt.Errorf("unexpected wallet spend response")
		}
		short, long, count, first = values[0], values[1], values[2], values[3]
	} else {
		walletSpend.Lock()
		defer walletSpend.Unlock()
		if minute >= walletSpend.sweepAt {
			for id, state := range walletSpend.users {
				if minute-state.last >= 60 {
					delete(walletSpend.users, id)
				}
			}
			walletSpend.sweepAt = minute + 5
		}
		local = walletSpend.users[userID]
		if local == nil || minute-local.last >= 60 {
			local = &walletSpendWindow{}
			walletSpend.users[userID] = local
		}
		local.last = max(local.last, minute)
		slot := &local.buckets[minute%60]
		if slot.minute < minute {
			slot.minute, slot.quota = minute, 0
		}
		if slot.minute == minute {
			slot.quota += int64(charge)
		}
		for _, sample := range local.buckets {
			if sample.quota <= 0 || sample.minute > minute || sample.minute <= minute-60 {
				continue
			}
			long += sample.quota
			first = min(first, sample.minute)
			count++
			if sample.minute > minute-10 {
				short += sample.quota
			}
		}
	}
	elapsed := float64(now.Unix()-first*60) / 60
	if count < 2 || elapsed < 3 || float64(long) < 0.05*common.QuotaPerUnit || balance <= 0 || short <= 0 {
		return none, nil
	}
	rate := 0.6*float64(short)/min(10, elapsed) + 0.4*float64(long)/min(60, elapsed)
	if rate <= 0 || math.IsNaN(rate) || math.IsInf(rate, 0) {
		return none, nil
	}
	eta := float64(balance) / rate
	var tier int
	switch {
	case warn10 && eta <= 10:
		tier = 10
	case warn30 && eta <= 30:
		tier = 30
	default:
		return none, nil
	}
	if local != nil {
		if local.claimed10 || (tier == 30 && local.claimed30) {
			return none, nil
		}
		if tier == 10 {
			local.claimed10 = true
		} else {
			local.claimed30 = true
		}
	} else {
		claimed, err := walletWarningClaimScript.Run(context.Background(), common.RDB, []string{walletSpendKey(userID)}, tier).Int()
		if err != nil || claimed == 0 {
			return none, err
		}
	}
	return WalletTimeWarning{Tier: tier, Minutes: max(1, int(math.Ceil(eta))), RateUSD: rate * 60 / common.QuotaPerUnit, BalanceUSD: float64(balance) / common.QuotaPerUnit}, nil
}

// A failed delivery releases only its own tier. Passing zero re-arms both
// tiers after a confirmed top-up, keeping the current consumption history.
func ResetWalletTimeWarning(userID, tier int) error {
	if common.RedisEnabled {
		fields := []string{"tier30", "tier10"}
		if tier != 0 {
			fields = []string{fmt.Sprintf("tier%d", tier)}
		}
		return common.RDB.HDel(context.Background(), walletSpendKey(userID), fields...).Err()
	}
	walletSpend.Lock()
	defer walletSpend.Unlock()
	if state := walletSpend.users[userID]; state != nil {
		if tier == 0 || tier == 30 {
			state.claimed30 = false
		}
		if tier == 0 || tier == 10 {
			state.claimed10 = false
		}
	}
	return nil
}
