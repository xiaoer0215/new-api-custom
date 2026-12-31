package model

import (
	"encoding/binary"
	"errors"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/samber/hot"
)

// Keep a successful retry on the same key without caching the credential.
var dispatchKeyBindings = hot.NewHotCache[string, uint64](hot.LRU, 16384).WithTTL(time.Hour).Build()

func (d *DispatchRequest) keyScope() string {
	return d.Session + "\x00" + strconv.Itoa(d.AdmittedID) + "\x00"
}

// GetSessionEnabledKey ranks the currently enabled keys by a stable digest.
// A disabled key cannot win, even if it previously served this session.
func (d *DispatchRequest) GetSessionEnabledKey(ch *Channel, excluded string) (string, int, *types.NewAPIError) {
	prefix := d.keyScope()
	preferred, found, _ := dispatchKeyBindings.Get(prefix)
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
