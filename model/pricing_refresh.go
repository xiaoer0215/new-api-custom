package model

import (
	"hash/fnv"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
)

// Keep a stable revision across nodes, independent of option load order.
// Status reads never need to rebuild pricing or query the database.
var pricingOptionVersions = struct {
	sync.Mutex
	values   map[string]uint64
	revision atomic.Uint64
}{values: make(map[string]uint64)}

func PricingRevision() string {
	return strconv.FormatUint(pricingOptionVersions.revision.Load(), 16)
}

func RecordPricingOption(key, value string) {
	switch key {
	case "pricing_history", "GroupRatio", "GroupGroupRatio", "GroupRatioDiscounts", "GroupGroupRatioDiscounts",
		"UserUsableGroups", "UserGroupDisplayNames", "UserGroupIcons", "AutoGroups":
	default:
		if !IsModelPricingOption(key) && !strings.HasPrefix(key, "model_square_setting.") {
			return
		}
	}
	hash := fnv.New64a()
	hash.Write([]byte(key))
	hash.Write([]byte{0})
	hash.Write([]byte(value))
	next := hash.Sum64()
	versions := &pricingOptionVersions
	versions.Lock()
	defer versions.Unlock()
	previous := versions.values[key]
	versions.values[key] = next
	versions.revision.Store(versions.revision.Load() ^ previous ^ next)
}

// RefreshPricing 强制立即重新计算与定价相关的缓存。
// 该方法用于需要最新数据的内部管理 API，
// 因此会绕过默认的 1 分钟延迟刷新。
func RefreshPricing() {
	updatePricingLock.Lock()
	defer updatePricingLock.Unlock()

	modelSupportEndpointsLock.Lock()
	defer modelSupportEndpointsLock.Unlock()

	updatePricing()
}
