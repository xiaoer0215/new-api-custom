package controller

import (
	"encoding/xml"
	"io"
	"regexp"
	"strings"
)

var (
	qualitySVGElement        = regexp.MustCompile(`^(svg|g|defs|symbol|use|path|rect|line|polyline|polygon|circle|ellipse|linearGradient|radialGradient|stop|clipPath|mask|pattern|marker|filter|feGaussianBlur|feColorMatrix|feMerge|feMergeNode|feOffset|feFlood|feComposite|feBlend|animate|animateTransform|animateMotion|mpath|style)$`)
	qualitySVGAttribute      = regexp.MustCompile(`^(id|class|viewBox|preserveAspectRatio|x|y|x1|x2|y1|y2|width|height|cx|cy|r|rx|ry|fx|fy|d|points|path|pathLength|transform|opacity|color|fill|fill-rule|fill-opacity|stroke|stroke-(width|opacity|linecap|linejoin|miterlimit|dasharray|dashoffset)|vector-effect|paint-order|display|visibility|gradientUnits|gradientTransform|spreadMethod|stop-color|stop-opacity|offset|clip-path|clip-rule|clipPathUnits|mask|maskUnits|maskContentUnits|patternUnits|patternTransform|marker-(start|mid|end)|markerWidth|markerHeight|refX|refY|orient|filter|filterUnits|in|in2|result|stdDeviation|dx|dy|flood-color|flood-opacity|operator|mode|type|values|dur|begin|end|repeatCount|repeatDur|from|to|by|additive|accumulate|calcMode|keyTimes|keySplines|keyPoints|rotate|attributeName)$`)
	qualityAnimatedAttribute = regexp.MustCompile(`^(x|y|x1|x2|y1|y2|width|height|cx|cy|r|rx|ry|d|points|transform|opacity|fill|fill-opacity|stroke|stroke-width|stroke-opacity|stroke-dashoffset|stop-color|stop-opacity|offset)$`)
	qualityPaintProperty     = regexp.MustCompile(`^(animation(-name|-duration|-delay|-iteration-count|-timing-function|-direction|-fill-mode|-play-state)?|transform(-box|-origin)?|opacity|color|background(-color)?|fill(-opacity|-rule)?|stroke(-width|-opacity|-linecap|-linejoin|-dasharray|-dashoffset)?|filter|clip-path|visibility|display|stop-color|stop-opacity|d)$`)
	qualityLocalURL          = regexp.MustCompile(`^url\(#[A-Za-z_][\w-]*\)$`)
	qualityValue             = regexp.MustCompile(`^[A-Za-z0-9#%.,_()+\s-]+$`)
	qualityFrame             = regexp.MustCompile(`^(from|to|[0-9]+(\.[0-9]+)?%)$`)
	qualityFrames            = regexp.MustCompile(`^@keyframes [A-Za-z_][\w-]*$`)
)

// Only local paint references are needed. No CSS escapes, comments, external
// references, scriptable URLs or arbitrary resource-bearing declarations.
func qualityPaintValue(value string) bool {
	if qualityLocalURL.MatchString(value) {
		return true
	}
	lower := strings.ToLower(value)
	return qualityValue.MatchString(value) && !strings.Contains(lower, "url") && !strings.Contains(lower, "expression") && !strings.Contains(lower, "image(")
}

func qualityDeclarations(src string) string {
	var out strings.Builder
	for decl := range strings.SplitSeq(src, ";") {
		key, value, ok := strings.Cut(decl, ":")
		key, value = strings.TrimSpace(key), strings.TrimSpace(value)
		if ok && qualityPaintProperty.MatchString(key) && qualityPaintValue(value) {
			out.WriteString(key + ":" + value + ";")
		}
	}
	return out.String()
}

// Rebuild the supported CSS subset from parsed rules. Only keyframes and a
// single reduced-motion override can contain nested rules.
func qualityAnimationCSS(src string, frames, nested bool) string {
	var out strings.Builder
	splitPedalRules(pedalComment.ReplaceAllString(src, ""), func(selector, body string) bool {
		switch {
		case !nested && qualityFrames.MatchString(selector):
			body = qualityAnimationCSS(body, true, true)
		case !nested && strings.Join(strings.Fields(selector), "") == "@media(prefers-reduced-motion:reduce)":
			body = qualityAnimationCSS(body, false, true)
		default:
			for part := range strings.SplitSeq(selector, ",") {
				part = strings.TrimSpace(part)
				if frames && !qualityFrame.MatchString(part) || !frames && part != "svg" && !pedalIdent.MatchString(part) {
					return true
				}
			}
			body = qualityDeclarations(body)
		}
		if body != "" {
			out.WriteString(selector + "{" + body + "}")
		}
		return true
	})
	return out.String()
}

func qualitySVGTag(tag xml.StartElement) (xml.StartElement, bool) {
	name := tag.Name.Local
	if !qualitySVGElement.MatchString(name) || tag.Name.Space != "" && tag.Name.Space != "http://www.w3.org/2000/svg" {
		return xml.StartElement{}, false
	}
	out := xml.StartElement{Name: xml.Name{Local: name}}
	if name == "svg" {
		out.Attr = append(out.Attr, xml.Attr{Name: xml.Name{Local: "xmlns"}, Value: "http://www.w3.org/2000/svg"})
	}
	seen := make(map[string]bool)
	for _, attr := range tag.Attr {
		key, value := attr.Name.Local, strings.TrimSpace(attr.Value)
		if attr.Name.Space != "" && !(attr.Name.Space == "http://www.w3.org/1999/xlink" && key == "href") {
			continue
		}
		if seen[key] || value == "" {
			continue
		}
		switch key {
		case "href":
			if (name != "use" && name != "mpath" && name != "linearGradient" && name != "radialGradient") || !strings.HasPrefix(value, "#") || !pedalIdent.MatchString(value) {
				continue
			}
		case "style":
			value = qualityDeclarations(value)
			if value == "" {
				continue
			}
		case "attributeName":
			if !qualityAnimatedAttribute.MatchString(value) {
				return xml.StartElement{}, false
			}
		default:
			if !qualitySVGAttribute.MatchString(key) {
				continue
			}
			candidate := value
			switch key {
			case "values", "keyTimes", "keySplines", "keyPoints", "begin", "end":
				candidate = strings.ReplaceAll(candidate, ";", " ")
			}
			if !qualityPaintValue(candidate) {
				continue
			}
		}
		seen[key] = true
		out.Attr = append(out.Attr, xml.Attr{Name: xml.Name{Local: key}, Value: value})
	}
	return out, (name != "animate" && name != "animateTransform") || seen["attributeName"]
}

// SVG comes from an upstream model. Re-encode drawing primitives and
// animation only. All text, metadata, comments and unknown subtrees are
// discarded, including the embedded self-review and candy answer.
func publicQualitySVG(src string) string {
	if len(src) == 0 || len(src) > 60000 {
		return ""
	}
	dec := xml.NewDecoder(strings.NewReader(src))
	var out strings.Builder
	enc := xml.NewEncoder(&out)
	root, depth := false, 0
	for {
		token, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return ""
		}
		switch t := token.(type) {
		case xml.StartElement:
			if depth >= 64 || depth == 0 && (root || t.Name.Local != "svg") {
				return ""
			}
			tag, ok := qualitySVGTag(t)
			if !ok {
				if depth == 0 || dec.Skip() != nil {
					return ""
				}
				continue
			}
			if tag.Name.Local == "style" {
				var css string
				if dec.DecodeElement(&css, &t) != nil || enc.EncodeElement(qualityAnimationCSS(css, false, false), tag) != nil {
					return ""
				}
				continue
			}
			if enc.EncodeToken(tag) != nil {
				return ""
			}
			root = true
			depth++
		case xml.EndElement:
			if enc.EncodeToken(xml.EndElement{Name: xml.Name{Local: t.Name.Local}}) != nil {
				return ""
			}
			depth--
		}
	}
	if !root || depth != 0 || enc.Flush() != nil {
		return ""
	}
	return out.String()
}
