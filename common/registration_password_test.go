package common

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRegistrationPasswordMeetsFairStrength(t *testing.T) {
	for _, tc := range []struct {
		password string
		fair     bool
	}{
		{"Ab3!", false}, {"bluerock", false}, {"bluerock7", true},
		{"strawberries", true}, {"Password123!", false}, {"1232322234424", true},
		{"12323222", false}, {"9876543210987", false}, {"789012345678", false},
		{"poiuytrewq", false}, {"admiration7", true}, {"Λαχανικά7", true},
		{"moontide７", true}, {"47819306!", true}, {"MOONLIGHT7", true},
		{"moonlight7!", true}, {"Moonlight7!", true},
		{strings.Repeat("🌊", 15), false},
		{strings.Repeat("海🌊", 16), true}, {strings.Repeat("海🌊", 16) + "a", false},
		{strings.Repeat("x7", 16), true}, {strings.Repeat("x7", 16) + "A", false},
		{strings.Repeat("海岸", 65), false},
	} {
		assert.Equal(t, tc.fair, RegistrationPasswordMeetsFairStrength(tc.password), "%q", tc.password)
	}
}
