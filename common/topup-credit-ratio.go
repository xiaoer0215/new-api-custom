package common

import (
	"strings"
	"sync"

	"github.com/shopspring/decimal"
)

var topupGroupCreditRatio = map[string]float64{
	"default": 1,
	"vip":     1,
	"svip":    1,
}

var topupGroupCreditRatioMutex sync.RWMutex

func TopupGroupCreditRatio2JSONString() string {
	topupGroupCreditRatioMutex.RLock()
	defer topupGroupCreditRatioMutex.RUnlock()

	jsonBytes, err := Marshal(topupGroupCreditRatio)
	if err != nil {
		SysError("error marshalling topup group credit ratio: " + err.Error())
		return "{}"
	}
	return string(jsonBytes)
}

func UpdateTopupGroupCreditRatioByJSONString(jsonStr string) error {
	var next map[string]float64
	if err := UnmarshalJsonStr(jsonStr, &next); err != nil {
		return err
	}
	if next == nil {
		next = map[string]float64{}
	}

	topupGroupCreditRatioMutex.Lock()
	topupGroupCreditRatio = next
	topupGroupCreditRatioMutex.Unlock()
	return nil
}

func GetTopupGroupCreditRatioCopy() map[string]float64 {
	topupGroupCreditRatioMutex.RLock()
	defer topupGroupCreditRatioMutex.RUnlock()

	copyOfRatios := make(map[string]float64, len(topupGroupCreditRatio))
	for name, ratio := range topupGroupCreditRatio {
		copyOfRatios[name] = ratio
	}
	return copyOfRatios
}

func GetTopupGroupCreditRatio(name string) float64 {
	name = strings.TrimSpace(name)
	topupGroupCreditRatioMutex.RLock()
	ratio, ok := topupGroupCreditRatio[name]
	topupGroupCreditRatioMutex.RUnlock()
	if !ok || ratio <= 0 {
		return 1
	}
	return ratio
}

func ScaleAmountByTopupGroupCreditRatio(amount int64, fromGroup string, toGroup string) int64 {
	if amount <= 0 {
		return 0
	}
	fromGroup = strings.TrimSpace(fromGroup)
	toGroup = strings.TrimSpace(toGroup)
	if fromGroup == toGroup {
		return amount
	}

	scaledAmount := decimal.NewFromInt(amount).
		Mul(decimal.NewFromFloat(GetTopupGroupCreditRatio(toGroup))).
		Div(decimal.NewFromFloat(GetTopupGroupCreditRatio(fromGroup))).
		Round(0).
		IntPart()
	if scaledAmount <= 0 {
		return 0
	}
	return scaledAmount
}

func ScaleQuotaByTopupGroupCreditRatio(quota int, fromGroup string, toGroup string) int {
	return int(ScaleAmountByTopupGroupCreditRatio(int64(quota), fromGroup, toGroup))
}
