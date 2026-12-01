package setting

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

type modelRequestRateLimitPair [2]int

const maxRateLimitDurationSeconds = 24 * 60 * 60
const maxModelRequestRateLimitCount int64 = math.MaxInt64 / maxRateLimitDurationSeconds

func pickRateLimitInt(obj map[string]any, keys ...string) (int, bool) {
	for _, key := range keys {
		v, ok := obj[key]
		if !ok {
			continue
		}
		switch n := v.(type) {
		case float64:
			return int(n), true
		case float32:
			return int(n), true
		case int:
			return n, true
		case int64:
			return int(n), true
		case string:
			if parsed, err := strconv.Atoi(strings.TrimSpace(n)); err == nil {
				return parsed, true
			}
		}
	}
	return 0, false
}

var ModelRequestRateLimitEnabled = false
var ModelRequestRateLimitDurationMinutes = 1
var ModelRequestRateLimitCount = 0
var ModelRequestRateLimitSuccessCount = 1000
var ModelRequestRateLimitGroup = map[string]modelRequestRateLimitPair{}
var ModelRequestRateLimitMutex sync.RWMutex

func parseModelRequestRateLimitGroup(jsonStr string) (map[string]modelRequestRateLimitPair, error) {
	var raw map[string]json.RawMessage
	if err := common.UnmarshalJsonStr(jsonStr, &raw); err != nil {
		return nil, err
	}

	normalized := make(map[string]modelRequestRateLimitPair, len(raw))
	for group, itemBytes := range raw {
		var pair modelRequestRateLimitPair
		var arr []int
		if err := common.Unmarshal(itemBytes, &arr); err == nil {
			if len(arr) != 2 {
				return nil, fmt.Errorf("group %s: expected 2 integers, got %d", group, len(arr))
			}
			pair[0], pair[1] = arr[0], arr[1]
			normalized[group] = pair
			continue
		}

		var obj map[string]any
		if err := common.Unmarshal(itemBytes, &obj); err != nil {
			return nil, fmt.Errorf("group %s: %w", group, err)
		}

		first, ok := pickRateLimitInt(obj, "minute_total", "total", "count", "requests", "request", "0")
		if !ok {
			return nil, fmt.Errorf("group %s: missing rate limit total count", group)
		}
		second, ok := pickRateLimitInt(obj, "day_total", "success", "success_count", "max_success", "1")
		if !ok {
			return nil, fmt.Errorf("group %s: missing rate limit success count", group)
		}
		pair[0], pair[1] = first, second
		normalized[group] = pair
	}
	return normalized, nil
}

func ModelRequestRateLimitGroup2JSONString() string {
	ModelRequestRateLimitMutex.RLock()
	defer ModelRequestRateLimitMutex.RUnlock()

	jsonBytes, err := common.Marshal(ModelRequestRateLimitGroup)
	if err != nil {
		common.SysLog(common.LogText("error marshalling model ratio: %s", err.Error()))
	}
	return string(jsonBytes)
}

func UpdateModelRequestRateLimitGroupByJSONString(jsonStr string) error {
	decoded, err := parseModelRequestRateLimitGroup(jsonStr)
	if err != nil {
		return err
	}

	ModelRequestRateLimitMutex.Lock()
	defer ModelRequestRateLimitMutex.Unlock()
	ModelRequestRateLimitGroup = decoded
	if normalized, err := common.Marshal(decoded); err == nil {
		common.OptionMap["ModelRequestRateLimitGroup"] = string(normalized)
	}
	return nil
}

func GetGroupRateLimit(group string) (totalCount, successCount int, found bool) {
	ModelRequestRateLimitMutex.RLock()
	defer ModelRequestRateLimitMutex.RUnlock()

	if ModelRequestRateLimitGroup == nil {
		return 0, 0, false
	}

	limits, found := ModelRequestRateLimitGroup[group]
	if !found {
		return 0, 0, false
	}
	return limits[0], limits[1], true
}

func CheckModelRequestRateLimitGroup(jsonStr string) error {
	checkModelRequestRateLimitGroup, err := parseModelRequestRateLimitGroup(jsonStr)
	if err != nil {
		return err
	}

	for group, limits := range checkModelRequestRateLimitGroup {
		if limits[0] < 0 || limits[1] < 1 {
			return fmt.Errorf("group %s has negative rate limit values: [%d, %d]", group, limits[0], limits[1])
		}
		if int64(limits[0]) > maxModelRequestRateLimitCount || int64(limits[1]) > maxModelRequestRateLimitCount {
			return fmt.Errorf("group %s [%d, %d] exceeds max rate limit %d", group, limits[0], limits[1], maxModelRequestRateLimitCount)
		}
	}

	return nil
}
