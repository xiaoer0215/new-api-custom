/*
Copyright (C) 2023-2026 QuantumNous
*/
package system_setting

import (
	"errors"
	"regexp"
	"slices"

	"github.com/QuantumNous/new-api/common"
)

const SiteThemeOptionKey = "SiteTheme"

type SiteTheme struct {
	Mode          string `json:"mode"`
	Preset        string `json:"preset"`
	Accent        string `json:"accent"`
	Radius        string `json:"radius"`
	Variant       string `json:"variant"`
	Layout        string `json:"layout"`
	ContentLayout string `json:"contentLayout"`
	Dir           string `json:"dir"`
}

var siteAccentPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Only these public appearance settings can reach the client. Never expose
// arbitrary option JSON or allow CSS expressions as a color.
func ParseSiteTheme(value string) (*SiteTheme, error) {
	var theme SiteTheme
	if len(value) > 1024 || common.UnmarshalJsonStr(value, &theme) != nil ||
		!slices.Contains([]string{"system", "light", "dark"}, theme.Mode) ||
		!slices.Contains([]string{"default", "desk-blue", "custom", "anthropic", "simple-large", "underground", "rose-garden", "lake-view", "sunset-glow", "forest-whisper", "ocean-breeze", "lavender-dream"}, theme.Preset) ||
		!siteAccentPattern.MatchString(theme.Accent) ||
		!slices.Contains([]string{"default", "none", "0.3", "0.4", "0.5", "0.6"}, theme.Radius) ||
		!slices.Contains([]string{"sidebar", "floating", "inset"}, theme.Variant) ||
		!slices.Contains([]string{"default", "icon", "offcanvas"}, theme.Layout) ||
		!slices.Contains([]string{"full", "centered"}, theme.ContentLayout) ||
		!slices.Contains([]string{"ltr", "rtl"}, theme.Dir) {
		return nil, errors.New("Invalid site theme")
	}
	return &theme, nil
}
