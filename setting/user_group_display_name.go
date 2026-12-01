package setting

import (
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// UserGroupDisplayName stores the aliases shown to end users. The group key
// remains the stable value sent in API requests.
type UserGroupDisplayName struct {
	EN            string `json:"en"`
	ZH            string `json:"zh,omitempty"`
	ZHCN          string `json:"zh_cn,omitempty"`
	ZHTW          string `json:"zh_tw,omitempty"`
	DescriptionEN string `json:"description_en,omitempty"`
}

var userGroupDisplayNames = map[string]UserGroupDisplayName{}
var userGroupDisplayNamesMutex sync.RWMutex

func normalizeUserGroupDisplayName(value UserGroupDisplayName) UserGroupDisplayName {
	zhTW := strings.TrimSpace(value.ZHTW)
	if zhTW == "" {
		zhTW = strings.TrimSpace(value.ZH)
	}
	if zhTW == "" {
		zhTW = strings.TrimSpace(value.ZHCN)
	}
	return UserGroupDisplayName{
		EN:            strings.TrimSpace(value.EN),
		ZHTW:          zhTW,
		DescriptionEN: strings.TrimSpace(value.DescriptionEN),
	}
}

func GetUserGroupDisplayNamesCopy() map[string]UserGroupDisplayName {
	userGroupDisplayNamesMutex.RLock()
	defer userGroupDisplayNamesMutex.RUnlock()

	copyMap := make(map[string]UserGroupDisplayName, len(userGroupDisplayNames))
	for key, value := range userGroupDisplayNames {
		copyMap[key] = value
	}
	return copyMap
}

func GetUserGroupDisplayNamesEnglishCopy() map[string]string {
	userGroupDisplayNamesMutex.RLock()
	defer userGroupDisplayNamesMutex.RUnlock()

	copyMap := make(map[string]string, len(userGroupDisplayNames))
	for key, value := range userGroupDisplayNames {
		if value.EN != "" {
			copyMap[key] = value.EN
		} else {
			copyMap[key] = key
		}
	}
	return copyMap
}

func UserGroupDisplayNames2JSONString() string {
	userGroupDisplayNamesMutex.RLock()
	defer userGroupDisplayNamesMutex.RUnlock()

	data, err := common.Marshal(userGroupDisplayNames)
	if err != nil {
		common.SysLog("error marshalling user group display names: " + err.Error())
		return "{}"
	}
	return string(data)
}

func UpdateUserGroupDisplayNamesByJSONString(jsonStr string) error {
	decoded := make(map[string]UserGroupDisplayName)
	if strings.TrimSpace(jsonStr) != "" {
		if err := common.UnmarshalJsonStr(jsonStr, &decoded); err != nil {
			return err
		}
	}

	next := make(map[string]UserGroupDisplayName, len(decoded))
	for groupName, display := range decoded {
		groupName = strings.TrimSpace(groupName)
		if groupName == "" {
			continue
		}
		normalized := normalizeUserGroupDisplayName(display)
		if normalized.EN == "" && normalized.ZH == "" && normalized.ZHCN == "" && normalized.ZHTW == "" && normalized.DescriptionEN == "" {
			continue
		}
		next[groupName] = normalized
	}

	userGroupDisplayNamesMutex.Lock()
	userGroupDisplayNames = next
	userGroupDisplayNamesMutex.Unlock()
	return nil
}
