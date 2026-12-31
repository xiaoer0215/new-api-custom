package model

import (
	"context"
	"encoding/binary"
	"errors"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/go-redis/redis/v8"
	"github.com/samber/hot"
)

const dispatchKeyBindingNamespace = "new-api:dispatch:key-binding:v1:"

// Keep a successful retry on the same key without caching the credential.
// Redis is preferred when configured so a session keeps its upstream key when
// requests land on different gateway instances. The process-local cache is a
// fallback for installations without Redis and for a temporary Redis outage.
var dispatchKeyBindings = hot.NewHotCache[string, uint64](hot.LRU, 16384).WithTTL(time.Hour).Build()

func dispatchKeyBindingRedisKey(scope string) string {
	return dispatchKeyBindingNamespace + scope
}

func getDispatchKeyBinding(scope string) (uint64, bool) {
	if common.RedisEnabled && common.RDB != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		value, err := common.RDB.Get(ctx, dispatchKeyBindingRedisKey(scope)).Result()
		cancel()
		if err == nil {
			weight, parseErr := strconv.ParseUint(value, 10, 64)
			if parseErr == nil {
				return weight, true
			}
		} else if !errors.Is(err, redis.Nil) {
			// Fall through to the local cache. A Redis outage must not make a
			// request lose its normal dispatch path.
		}
	}
	preferred, found, _ := dispatchKeyBindings.Get(scope)
	return preferred, found
}

func setDispatchKeyBinding(scope string, weight uint64) {
	dispatchKeyBindings.Set(scope, weight)
	if !common.RedisEnabled || common.RDB == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	_ = common.RDB.Set(ctx, dispatchKeyBindingRedisKey(scope), strconv.FormatUint(weight, 10), time.Hour).Err()
	cancel()
}

func deleteDispatchKeyBinding(scope string) {
	dispatchKeyBindings.Delete(scope)
	if !common.RedisEnabled || common.RDB == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	_ = common.RDB.Del(ctx, dispatchKeyBindingRedisKey(scope)).Err()
	cancel()
}

func (d *DispatchRequest) keyScope() string {
	return d.Session + "\x00" + strconv.Itoa(d.AdmittedID) + "\x00"
}

// GetSessionEnabledKey ranks the currently enabled keys by a stable digest.
// A disabled key cannot win, even if it previously served this session.
func (d *DispatchRequest) GetSessionEnabledKey(ch *Channel, excluded string) (string, int, *types.NewAPIError) {
	prefix := d.keyScope()
	preferred, found := getDispatchKeyBinding(prefix)
	keys := ch.GetKeys()
	lock := GetChannelPollingLock(ch.Id)
	lock.Lock()
	defer lock.Unlock()
	best := -1
	var weight uint64
	d.keySelected = false
	d.SessionKeyChanged = false
	for i, key := range keys {
		if key == "" || key == excluded {
			continue
		}
		if status, ok := ch.ChannelInfo.MultiKeyStatusList[i]; ok && status != common.ChannelStatusEnabled {
			continue
		}
		hash := common.Sha256Raw([]byte(prefix + key))
		w := binary.BigEndian.Uint64(hash[:8])
		if found && w == preferred {
			best, weight = i, w
			break
		}
		if best < 0 || w > weight {
			best = i
			weight = w
		}
	}
	if best < 0 {
		return "", 0, types.NewError(errors.New("no enabled keys"), types.ErrorCodeChannelNoAvailableKey)
	}
	d.keySelected, d.keyWeight = true, weight
	d.SessionKeyChanged = found && preferred != weight
	return keys[best], best, nil
}
