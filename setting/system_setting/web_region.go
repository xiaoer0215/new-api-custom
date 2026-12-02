package system_setting

import (
	"fmt"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"golang.org/x/text/language"
)

const WebRegionRestrictionOptionKey = "WebRegionRestrictionEnabled"
const WebRegionCountriesOptionKey = "WebRegionRestrictedCountries"

func WebRegionRestrictionEnabled() bool {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	return common.OptionMap[WebRegionRestrictionOptionKey] == "true"
}

func NormalizeWebRegionCountries(raw string) (string, error) {
	if len(raw) > 2048 {
		return "", fmt.Errorf("too many restricted countries")
	}
	if strings.TrimSpace(raw) == "" {
		return "", nil
	}
	countries := strings.Split(raw, ",")
	for i, country := range countries {
		country = strings.ToUpper(strings.TrimSpace(country))
		region, err := language.ParseRegion(country)
		if len(country) != 2 || err != nil || !region.IsCountry() || region.String() != country {
			return "", fmt.Errorf("invalid country or region code: %q", country)
		}
		countries[i] = country
	}
	slices.Sort(countries)
	return strings.Join(slices.Compact(countries), ","), nil
}

func WebRegionRestrictedCountries() []string {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[WebRegionCountriesOptionKey]
	common.OptionMapRWMutex.RUnlock()
	normalized, err := NormalizeWebRegionCountries(raw)
	if err != nil {
		return []string{"CN"}
	}
	if normalized == "" {
		return nil
	}
	return strings.Split(normalized, ",")
}
