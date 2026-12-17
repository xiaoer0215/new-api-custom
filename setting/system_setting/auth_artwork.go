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
	"encoding/xml"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

const AuthArtworkOptionKey = "AuthArtworkConfig"

type AuthArtworkLocale struct {
	Eyebrow     *string `json:"eyebrow,omitempty"`
	Title       *string `json:"title,omitempty"`
	Highlight   *string `json:"highlight,omitempty"`
	Description *string `json:"description,omitempty"`
	Badge       *string `json:"badge,omitempty"`
	SideText    *string `json:"sideText,omitempty"`
	Footer      *string `json:"footer,omitempty"`
	Brands      *string `json:"brands,omitempty"`
	SVG         *string `json:"svg,omitempty"`
}

type AuthArtworkConfig struct {
	Version         int                          `json:"version"`
	Enabled         bool                         `json:"enabled"`
	ShowText        bool                         `json:"showText"`
	DefaultLanguage string                       `json:"defaultLanguage"`
	SVG             string                       `json:"svg"`
	Locales         map[string]AuthArtworkLocale `json:"locales"`
}

// Version 1 is stored as one option so translations and artwork publish together.
func ValidateAuthArtworkConfig(value string) error {
	if value == "" {
		return nil
	}
	if len(value) > 1024*1024 {
		return fmt.Errorf("Auth artwork configuration exceeds 1 MiB")
	}
	var config AuthArtworkConfig
	if err := common.UnmarshalJsonStr(value, &config); err != nil {
		return fmt.Errorf("Invalid auth artwork JSON: %w", err)
	}
	languages := map[string]bool{"en": true, "zhCN": true, "zhTW": true, "fr": true, "ru": true, "ja": true, "vi": true}
	if config.Version != 1 || !languages[config.DefaultLanguage] {
		return fmt.Errorf("Unsupported auth artwork version or default language")
	}
	if err := validateAuthArtworkSVG(config.SVG); err != nil {
		return err
	}
	for language, content := range config.Locales {
		if !languages[language] {
			return fmt.Errorf("Unsupported auth artwork language: %s", language)
		}
		for _, text := range []*string{content.Eyebrow, content.Title, content.Highlight, content.Description, content.Badge, content.SideText, content.Footer, content.Brands} {
			if text != nil && utf8.RuneCountInString(*text) > 2000 {
				return fmt.Errorf("Auth artwork text exceeds 2000 characters")
			}
		}
		if content.SVG != nil {
			if err := validateAuthArtworkSVG(*content.SVG); err != nil {
				return err
			}
		}
	}
	return nil
}

// Animations may only change presentation and geometry on their parent.
func validArtworkAnimation(node xml.StartElement) bool {
	var target, transformType string
	for _, attr := range node.Attr {
		switch strings.ToLower(attr.Name.Local) {
		case "href", "style":
			return false
		case "attributename":
			target = attr.Value
		case "type":
			transformType = attr.Value
		}
		if strings.Contains(strings.ToLower(attr.Value), "url(") {
			return false
		}
	}
	switch node.Name.Local {
	case "animate":
		switch target {
		case "opacity", "fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width",
			"stroke-dasharray", "stroke-dashoffset", "stop-color", "stop-opacity", "color", "flood-color",
			"flood-opacity", "x", "y", "x1", "x2", "y1",
			"y2", "cx", "cy", "r", "rx", "ry",
			"fx", "fy", "width", "height", "offset", "d",
			"points", "stdDeviation":
			return true
		}
	case "animateTransform":
		if target != "transform" && target != "gradientTransform" && target != "patternTransform" {
			return false
		}
		switch transformType {
		case "translate", "scale", "rotate", "skewX", "skewY":
			return true
		}
	case "animateMotion":
		return target == ""
	}
	return false
}

func validateAuthArtworkSVG(source string) error {
	if strings.TrimSpace(source) == "" {
		return nil
	}
	if len(source) > 256*1024 {
		return fmt.Errorf("Each auth artwork SVG must be at most 256 KiB")
	}
	decoder := xml.NewDecoder(strings.NewReader(source))
	depth, roots := 0, 0
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return fmt.Errorf("Invalid auth artwork SVG: %w", err)
		}
		switch node := token.(type) {
		case xml.StartElement:
			if depth == 0 {
				roots++
				if roots != 1 || node.Name.Local != "svg" || (node.Name.Space != "" && node.Name.Space != "http://www.w3.org/2000/svg") {
					return fmt.Errorf("Auth artwork must contain one SVG root")
				}
			}
			depth++
			name := strings.ToLower(node.Name.Local)
			if name == "script" || name == "foreignobject" || name == "style" || name == "set" ||
				(strings.HasPrefix(name, "animate") && !validArtworkAnimation(node)) {
				return fmt.Errorf("Unsupported auth artwork SVG element or animation target")
			}
			for _, attr := range node.Attr {
				key := strings.ToLower(attr.Name.Local)
				if strings.HasPrefix(key, "on") || (key == "href" && !strings.HasPrefix(strings.TrimSpace(attr.Value), "#")) {
					return fmt.Errorf("Auth artwork SVG cannot contain event handlers or external references")
				}
			}
		case xml.EndElement:
			depth--
		case xml.Directive:
			return fmt.Errorf("SVG declarations are not supported")
		case xml.CharData:
			if depth == 0 && strings.TrimSpace(string(node)) != "" {
				return fmt.Errorf("Text outside SVG root")
			}
		}
	}
	if roots != 1 || depth != 0 {
		return fmt.Errorf("Invalid SVG root")
	}
	return nil
}
