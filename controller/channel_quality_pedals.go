package controller

import (
	"encoding/xml"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/model"
)

// Inspect the actual shape and transform keyframes for common CSS pedal rigs.
// Unsupported animation syntax has no local verdict.
type pedalElement struct {
	XMLName   xml.Name
	Class     string         `xml:"class,attr"`
	ID        string         `xml:"id,attr"`
	Part      string         `xml:"data-quality-part,attr"`
	Style     string         `xml:"style,attr"`
	Transform string         `xml:"transform,attr"`
	Path      string         `xml:"d,attr"`
	Text      string         `xml:",chardata"`
	Children  []pedalElement `xml:",any"`
}

type pedalStyles struct {
	rules  map[string]map[string]string
	frames map[string]string
}

// Only accept flat class/ID rules, keyframes and the reduced-motion override.
// A different cascade may move the legs differently.
func splitPedalRules(css string, visit func(string, string) bool) bool {
	for strings.TrimSpace(css) != "" {
		before, rest, ok := strings.Cut(css, "{")
		if !ok {
			return false
		}
		depth, end := 1, 0
		for end < len(rest) && depth > 0 {
			switch rest[end] {
			case '{':
				depth++
			case '}':
				depth--
			}
			end++
		}
		if depth != 0 || !visit(strings.TrimSpace(before), strings.TrimSpace(rest[:end-1])) {
			return false
		}
		css = rest[end:]
	}
	return true
}

var pedalIdent = regexp.MustCompile(`^[.#][A-Za-z_][\w-]*$`)
var pedalComment = regexp.MustCompile(`(?s)/\*.*?\*/`)

func (s pedalStyles) read(selector, body string) bool {
	if name, ok := strings.CutPrefix(selector, "@keyframes "); ok {
		s.frames[strings.TrimSpace(name)] = body
		return true
	}
	if strings.Join(strings.Fields(selector), "") == "@media(prefers-reduced-motion:reduce)" {
		return true
	}
	// Page paint and glow do not affect the limb geometry.
	geometry := false
	for decl := range strings.SplitSeq(body, ";") {
		key, _, _ := strings.Cut(decl, ":")
		key = strings.TrimSpace(key)
		if strings.HasPrefix(key, "animation") || strings.HasPrefix(key, "transform") || key == "d" {
			geometry = true
			break
		}
	}
	if !geometry {
		return true
	}
	for selector := range strings.SplitSeq(selector, ",") {
		selector = strings.TrimSpace(selector)
		if !pedalIdent.MatchString(selector) {
			return false
		}
		props := s.rules[selector]
		if props == nil {
			props = map[string]string{}
			s.rules[selector] = props
		}
		for decl := range strings.SplitSeq(body, ";") {
			k, v, ok := strings.Cut(decl, ":")
			if ok {
				props[strings.TrimSpace(k)] = strings.TrimSpace(v)
			}
		}
	}
	return true
}

type pedalPoint struct{ x, y float64 }
type pedalFrame struct {
	t      float64
	points []pedalPoint
}
type pedalTrack struct {
	duration string
	frames   []pedalFrame
}

const pedalNumber = `([-+]?(?:[0-9]*\.)?[0-9]+)`

var pedalMove = regexp.MustCompile(`^transform\s*:\s*translate\(\s*` + pedalNumber + `px\s*,\s*` + pedalNumber + `px\s*\)\s*;?$`)
var pedalLeg = regexp.MustCompile(`^d\s*:\s*path\(["']\s*M\s*` + pedalNumber + `[ ,]+` + pedalNumber + `\s*L\s*` + pedalNumber + `[ ,]+` + pedalNumber + `\s*L\s*` + pedalNumber + `[ ,]+` + pedalNumber + `\s*["']\)\s*;?$`)
var pedalRotation = regexp.MustCompile(`^transform\s*:\s*rotate\(\s*` + pedalNumber + `deg\s*\)\s*;?$`)
var pedalDuration = regexp.MustCompile(`^(?:[0-9]*\.)?[0-9]+m?s$`)

func (s pedalStyles) track(e *pedalElement, pattern *regexp.Regexp) (pedalTrack, bool) {
	var track pedalTrack
	var props map[string]string
	if e.Style != "" {
		return track, false
	}
	selectors := []string{"#" + e.ID}
	for _, class := range strings.Fields(e.Class) {
		selectors = append(selectors, "."+class)
	}
	for _, selector := range selectors {
		if rule := s.rules[selector]; rule != nil {
			if props != nil {
				return track, false
			}
			props = rule
		}
	}
	fields := strings.Fields(props["animation"])
	if len(fields) != 4 || !pedalDuration.MatchString(fields[1]) || fields[2] != "linear" || fields[3] != "infinite" {
		return track, false
	}
	for k := range props {
		if strings.HasPrefix(k, "animation-") || k == "transform" || k == "d" {
			return track, false
		}
	}
	track.duration = fields[1]
	seen := map[float64]bool{}
	ok := splitPedalRules(s.frames[fields[0]], func(selector, body string) bool {
		m := pattern.FindStringSubmatch(body)
		if m == nil {
			return false
		}
		var pts []pedalPoint
		for i := 1; i < len(m); i += 2 {
			x, err := strconv.ParseFloat(m[i], 64)
			if err != nil {
				return false
			}
			y := 0.0
			if i+1 < len(m) {
				y, err = strconv.ParseFloat(m[i+1], 64)
				if err != nil {
					return false
				}
			}
			pts = append(pts, pedalPoint{x, y})
		}
		for key := range strings.SplitSeq(selector, ",") {
			key = strings.TrimSpace(key)
			switch key {
			case "from":
				key = "0%"
			case "to":
				key = "100%"
			}
			value, ok := strings.CutSuffix(key, "%")
			if !ok {
				return false
			}
			t, err := strconv.ParseFloat(value, 64)
			if err != nil || math.IsNaN(t) || t < 0 || t > 100 || seen[t] {
				return false
			}
			seen[t] = true
			track.frames = append(track.frames, pedalFrame{t, pts})
		}
		return true
	})
	sort.Slice(track.frames, func(i, j int) bool { return track.frames[i].t < track.frames[j].t })
	return track, ok && seen[0] && seen[100]
}

func pedalRole(e *pedalElement) string {
	for _, name := range append(strings.Fields(e.Class), e.ID, e.Part) {
		switch name {
		case "front-leg", "leg-near", "near-leg":
			return "near-leg"
		case "back-leg", "leg-far", "far-leg":
			return "far-leg"
		case "front-foot", "foot-near", "near-foot":
			return "near-foot"
		case "back-foot", "foot-far", "far-foot":
			return "far-foot"
		}
	}
	return ""
}

func checkPedalGroup(s pedalStyles, parts map[string]*pedalElement) *model.QualityCriterion {
	near, far := parts["near-leg"], parts["far-leg"]
	if near == nil || far == nil {
		return nil
	}
	// A whole rigid leg spun through a full turn has no knee articulation.
	// Check both real groups, including their geometry, before overruling a pass.
	var tracks [4]pedalTrack
	for i, e := range []*pedalElement{near, far} {
		if e.XMLName.Local != "g" || e.Transform != "" {
			break
		}
		tr, ok := s.track(e, pedalRotation)
		if !ok || len(tr.frames) != 2 || math.Abs(tr.frames[1].points[0].x-tr.frames[0].points[0].x) < 360 {
			break
		}
		paths := 0
		for _, c := range e.Children {
			if c.Class != "" || c.Style != "" || c.ID != "" || len(c.Children) > 0 || (c.XMLName.Local != "path" && c.XMLName.Local != "circle" && c.XMLName.Local != "rect") {
				return nil
			}
			if c.XMLName.Local == "path" && c.Path != "" {
				paths++
			}
		}
		if paths < 2 {
			return nil
		}
		if i == 1 {
			return &model.QualityCriterion{Grade: "fail", Evidence: "源码复核：两条完整腿各自作为刚性图组旋转一整圈。踩踏时膝盖角度固定，髋、膝和脚随踏板一起转动。"}
		}
	}
	for i, name := range []string{"near-leg", "far-leg", "near-foot", "far-foot"} {
		e := parts[name]
		if e == nil {
			return nil
		}
		pattern := pedalLeg
		if i < 2 {
			if e.XMLName.Local != "path" || e.Transform != "" || len(e.Children) > 0 {
				return nil
			}
		} else {
			if e.XMLName.Local != "g" {
				return nil
			}
			foot, pedal := false, false
			for _, c := range e.Children {
				if c.Class != "" || c.ID != "" || c.Style != "" || c.Transform != "" || len(c.Children) > 0 {
					return nil
				}
				foot = foot || c.XMLName.Local == "path" && c.Path != ""
				pedal = pedal || c.XMLName.Local == "rect"
			}
			if !foot || !pedal {
				return nil
			}
			pattern = pedalMove
		}
		tr, ok := s.track(e, pattern)
		if !ok || len(tr.frames) < 5 {
			return nil
		}
		if i != 0 && (len(tr.frames) != len(tracks[0].frames) || tr.duration != tracks[0].duration) {
			return nil
		}
		tracks[i] = tr
	}
	var center pedalPoint
	var radius, lastAngle, turn float64
	var movingKnee [2]bool
	for i, f := range tracks[0].frames {
		for side := 0; side < 2; side++ {
			leg, foot := tracks[side].frames[i], tracks[2+side].frames[i]
			if leg.t != f.t || foot.t != f.t || leg.points[2] != foot.points[0] || leg.points[0] != tracks[side].frames[0].points[0] {
				return nil
			}
			hip, knee, ankle := leg.points[0], leg.points[1], leg.points[2]
			if !(hip.y < knee.y && knee.y < ankle.y) {
				return nil
			}
			if knee != tracks[side].frames[0].points[1] {
				movingKnee[side] = true
			}
			if f.t == 100 && (knee != tracks[side].frames[0].points[1] || ankle != tracks[side].frames[0].points[2]) {
				return nil
			}
		}
		a, b := tracks[2].frames[i].points[0], tracks[3].frames[i].points[0]
		mid := pedalPoint{(a.x + b.x) / 2, (a.y + b.y) / 2}
		r := math.Hypot(a.x-b.x, a.y-b.y) / 2
		angle := math.Atan2(a.y-mid.y, a.x-mid.x)
		if i == 0 {
			center, radius = mid, r
		} else {
			delta := math.Remainder(angle-lastAngle, 2*math.Pi)
			if delta == 0 || math.Abs(delta) > math.Pi/2+.001 || delta*turn < 0 {
				return nil
			}
			turn += delta
		}
		if radius <= 0 || math.Hypot(mid.x-center.x, mid.y-center.y) > .02*radius || math.Abs(r-radius) > .08*radius {
			return nil
		}
		lastAngle = angle
	}
	if !movingKnee[0] || !movingKnee[1] || math.Abs(math.Abs(turn)-2*math.Pi) > .01 {
		return nil
	}
	return &model.QualityCriterion{Grade: "pass", Evidence: "源码复核：两腿髋点固定，膝盖随踩踏弯折，腿端与脚踏组使用相同的时间和坐标插值。两侧踏板绕同一中心反相完成一圈。"}
}

func inspectQualityPedals(svg string) *model.QualityCriterion {
	var root pedalElement
	if xml.Unmarshal([]byte(svg), &root) != nil {
		return nil
	}
	s := pedalStyles{map[string]map[string]string{}, map[string]string{}}
	var candidates []map[string]*pedalElement
	queue := []*pedalElement{&root}
	for len(queue) > 0 {
		e := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		if e.XMLName.Local == "style" && !splitPedalRules(pedalComment.ReplaceAllString(e.Text, ""), s.read) {
			return nil
		}
		if e.XMLName.Local == "defs" { // Definitions can contain styles, but unused shapes do not participate.
			for i := range e.Children {
				if e.Children[i].XMLName.Local == "style" {
					queue = append(queue, &e.Children[i])
				}
			}
			continue
		}
		if e.XMLName.Local == "metadata" {
			continue
		}
		parts := map[string]*pedalElement{}
		for i := range e.Children {
			c := &e.Children[i]
			queue = append(queue, c)
			if key := pedalRole(c); key != "" {
				// A second stroke of the same leg is common (outline/fill).
				// Conflicting geometry makes the role ambiguous.
				if prev := parts[key]; prev != nil && (c.XMLName.Local != "path" || prev.Path != c.Path || prev.Class != c.Class || prev.ID != c.ID || prev.Style != c.Style || prev.Transform != c.Transform || len(prev.Children) != 0 || len(c.Children) != 0) {
					return nil
				}
				parts[key] = c
			}
		}
		if parts["near-leg"] != nil && parts["far-leg"] != nil {
			candidates = append(candidates, parts)
		}
	}
	if len(candidates) != 1 {
		return nil
	}
	return checkPedalGroup(s, candidates[0])
}
