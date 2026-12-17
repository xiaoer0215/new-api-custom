/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
package system_setting

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAuthArtworkDeclarativeMotion(t *testing.T) {
	const artwork = `<svg xmlns="http://www.w3.org/2000/svg"><circle><animate attributeName="opacity" values="0;1;0" dur="2s"/><animateMotion path="M0 0H5" dur="3s"/><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s"/></circle></svg>`
	config := AuthArtworkConfig{Version: 1, Enabled: true, DefaultLanguage: "zhCN", SVG: artwork}
	encoded, err := common.Marshal(config)
	require.NoError(t, err)
	require.NoError(t, ValidateAuthArtworkConfig(string(encoded)))
	for _, element := range []string{
		`<animate attributeName="href" values="#one;#two"/>`, `<animate attributeName="style"/>`,
		`<animateTransform attributeName="href" type="translate"/>`, `<animateMotion href="#other"/>`,
		`<animate attributeName="fill" to="url(https://example.test/a)"/>`, `<set attributeName="opacity"/>`,
	} {
		assert.Error(t, validateAuthArtworkSVG("<svg>"+element+"</svg>"), element)
	}
}

func TestAuthArtworkValidation(t *testing.T) {
	title := "Custom title"
	config := AuthArtworkConfig{Version: 1, Enabled: true, ShowText: true, DefaultLanguage: "en", Locales: map[string]AuthArtworkLocale{"en": {Title: &title}}}
	encoded, err := common.Marshal(config)
	require.NoError(t, err)
	require.NoError(t, ValidateAuthArtworkConfig(string(encoded)))
	require.NoError(t, ValidateAuthArtworkConfig(""))
	for _, value := range []string{"null", "{}", "{", strings.Repeat(" ", 1024*1024+1)} {
		require.Error(t, ValidateAuthArtworkConfig(value))
	}
	for _, svg := range []string{`<svg><script/></svg>`, `<svg onload="alert(1)"/>`, `<svg><image href="https://example.com/a"/></svg>`, `<svg><animate/></svg>`, `<svg/><svg/>`, `<svg><path></svg>`, `<!DOCTYPE svg><svg/>`} {
		t.Run(svg, func(t *testing.T) { require.Error(t, validateAuthArtworkSVG(svg)) })
	}
	require.NoError(t, validateAuthArtworkSVG(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 860"><defs><linearGradient id="a"/></defs><path fill="url(#a)" d="M0 0H1"/></svg>`))
}
