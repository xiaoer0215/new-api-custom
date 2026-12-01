package ratio_setting

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/types"
)

var defaultGroupRatio = map[string]float64{
	"default": 1,
	"vip":     1,
	"svip":    1,
}

var groupRatioMap = types.NewRWMap[string, float64]()

var defaultGroupGroupRatio = map[string]map[string]float64{
	"vip": {
		"edit_this": 0.9,
	},
}

var groupGroupRatioMap = types.NewRWMap[string, map[string]float64]()

var defaultGroupSpecialUsableGroup = map[string]map[string]string{}

type GroupRatioSetting struct {
	GroupRatio               *types.RWMap[string, float64]                            `json:"group_ratio"`
	GroupGroupRatio          *types.RWMap[string, map[string]float64]                 `json:"group_group_ratio"`
	GroupSpecialUsableGroup  *types.RWMap[string, map[string]string]                  `json:"group_special_usable_group"`
	GroupRatioDiscounts      *types.RWMap[string, GroupRatioDiscount]                 `json:"group_ratio_discounts"`
	GroupGroupRatioDiscounts *types.RWMap[string, map[string]GroupGroupRatioDiscount] `json:"group_group_ratio_discounts"`
}

type GroupRatioDiscount struct {
	Enabled bool    `json:"enabled"`
	Ratio   float64 `json:"ratio"`
	EndAt   int64   `json:"end_at"`
}

type GroupGroupRatioDiscount struct {
	Enabled bool    `json:"enabled"`
	Ratio   float64 `json:"ratio"`
	EndAt   int64   `json:"end_at"`
}

var groupRatioDiscountMap = types.NewRWMap[string, GroupRatioDiscount]()
var groupGroupRatioDiscountMap = types.NewRWMap[string, map[string]GroupGroupRatioDiscount]()

var groupRatioSetting GroupRatioSetting

func init() {
	groupSpecialUsableGroup := types.NewRWMap[string, map[string]string]()
	groupSpecialUsableGroup.AddAll(defaultGroupSpecialUsableGroup)

	groupRatioMap.AddAll(defaultGroupRatio)
	groupGroupRatioMap.AddAll(defaultGroupGroupRatio)
	groupRatioDiscountMap.AddAll(map[string]GroupRatioDiscount{})
	groupGroupRatioDiscountMap.AddAll(map[string]map[string]GroupGroupRatioDiscount{})

	groupRatioSetting = GroupRatioSetting{
		GroupSpecialUsableGroup:  groupSpecialUsableGroup,
		GroupRatio:               groupRatioMap,
		GroupGroupRatio:          groupGroupRatioMap,
		GroupRatioDiscounts:      groupRatioDiscountMap,
		GroupGroupRatioDiscounts: groupGroupRatioDiscountMap,
	}

	config.GlobalConfig.Register("group_ratio_setting", &groupRatioSetting)
}

func GetGroupRatioSetting() *GroupRatioSetting {
	if groupRatioSetting.GroupSpecialUsableGroup == nil {
		groupRatioSetting.GroupSpecialUsableGroup = types.NewRWMap[string, map[string]string]()
		groupRatioSetting.GroupSpecialUsableGroup.AddAll(defaultGroupSpecialUsableGroup)
	}
	if groupRatioSetting.GroupRatioDiscounts == nil {
		groupRatioSetting.GroupRatioDiscounts = types.NewRWMap[string, GroupRatioDiscount]()
	}
	if groupRatioSetting.GroupGroupRatioDiscounts == nil {
		groupRatioSetting.GroupGroupRatioDiscounts = types.NewRWMap[string, map[string]GroupGroupRatioDiscount]()
	}
	return &groupRatioSetting
}

func GetGroupRatioCopy() map[string]float64 {
	return groupRatioMap.ReadAll()
}

func ContainsGroupRatio(name string) bool {
	_, ok := groupRatioMap.Get(name)
	return ok
}

func GroupRatio2JSONString() string {
	return groupRatioMap.MarshalJSONString()
}

func UpdateGroupRatioByJSONString(jsonStr string) error {
	return types.LoadFromJsonString(groupRatioMap, jsonStr)
}

func GetGroupRatioDiscountsCopy() map[string]GroupRatioDiscount {
	return groupRatioDiscountMap.ReadAll()
}

func GroupRatioDiscounts2JSONString() string {
	return groupRatioDiscountMap.MarshalJSONString()
}

func UpdateGroupRatioDiscountsByJSONString(jsonStr string) error {
	if err := CheckGroupRatioDiscounts(jsonStr); err != nil {
		return err
	}
	return types.LoadFromJsonString(groupRatioDiscountMap, jsonStr)
}

func GetActiveGroupRatioDiscount(name string) (GroupRatioDiscount, bool) {
	discount, ok := groupRatioDiscountMap.Get(name)
	if !ok || !discount.Enabled || discount.Ratio <= 0 || discount.EndAt <= time.Now().Unix() {
		return GroupRatioDiscount{}, false
	}
	return discount, true
}

func GetGroupRatio(name string) float64 {
	if discount, ok := GetActiveGroupRatioDiscount(name); ok {
		return discount.Ratio
	}
	ratio, ok := groupRatioMap.Get(name)
	if !ok {
		common.SysLog(common.LogText("group ratio not found: %s", name))
		return 1
	}
	return ratio
}

func GetGroupGroupRatio(userGroup, usingGroup string) (float64, bool) {
	if discount, ok := GetActiveGroupGroupRatioDiscount(userGroup, usingGroup); ok {
		return discount.Ratio, true
	}
	gp, ok := groupGroupRatioMap.Get(userGroup)
	if !ok {
		return -1, false
	}
	ratio, ok := gp[usingGroup]
	if !ok {
		return -1, false
	}
	return ratio, true
}

func GroupGroupRatio2JSONString() string {
	return groupGroupRatioMap.MarshalJSONString()
}

func UpdateGroupGroupRatioByJSONString(jsonStr string) error {
	return types.LoadFromJsonString(groupGroupRatioMap, jsonStr)
}

func GroupGroupRatioDiscounts2JSONString() string {
	return groupGroupRatioDiscountMap.MarshalJSONString()
}

func UpdateGroupGroupRatioDiscountsByJSONString(jsonStr string) error {
	if err := CheckGroupGroupRatioDiscounts(jsonStr); err != nil {
		return err
	}
	return types.LoadFromJsonString(groupGroupRatioDiscountMap, jsonStr)
}

func GetActiveGroupGroupRatioDiscount(userGroup, usingGroup string) (GroupGroupRatioDiscount, bool) {
	groups, ok := groupGroupRatioDiscountMap.Get(userGroup)
	if !ok {
		return GroupGroupRatioDiscount{}, false
	}
	discount, ok := groups[usingGroup]
	if !ok || !discount.Enabled || discount.Ratio <= 0 || discount.EndAt <= time.Now().Unix() {
		return GroupGroupRatioDiscount{}, false
	}
	return discount, true
}

func CheckGroupRatio(jsonStr string) error {
	checkGroupRatio := make(map[string]float64)
	err := common.UnmarshalJsonStr(jsonStr, &checkGroupRatio)
	if err != nil {
		return err
	}
	for name, ratio := range checkGroupRatio {
		if ratio < 0 {
			return errors.New("group ratio must be not less than 0: " + name)
		}
	}
	return nil
}

func CheckGroupRatioDiscounts(jsonStr string) error {
	discounts := make(map[string]GroupRatioDiscount)
	if err := common.UnmarshalJsonStr(jsonStr, &discounts); err != nil {
		return err
	}
	for name, discount := range discounts {
		if strings.TrimSpace(name) == "" || discount.Ratio < 0 {
			return errors.New("invalid group ratio discount: " + name)
		}
		if discount.Enabled && (discount.Ratio <= 0 || discount.EndAt <= 0) {
			return errors.New("enabled group ratio discount must have a positive ratio and end time: " + name)
		}
	}
	return nil
}

func CheckGroupGroupRatioDiscounts(jsonStr string) error {
	discounts := make(map[string]map[string]GroupGroupRatioDiscount)
	if err := common.UnmarshalJsonStr(jsonStr, &discounts); err != nil {
		return err
	}
	for userGroup, groups := range discounts {
		if strings.TrimSpace(userGroup) == "" {
			return errors.New("group group ratio discount user group must not be empty")
		}
		for usingGroup, discount := range groups {
			if strings.TrimSpace(usingGroup) == "" || discount.Ratio < 0 {
				return errors.New("invalid group group ratio discount")
			}
			if discount.Enabled && (discount.Ratio <= 0 || discount.EndAt <= 0) {
				return errors.New("enabled group group ratio discount must have a positive ratio and end time")
			}
		}
	}
	return nil
}
