// Adapted from Sub2API backend/internal/chanshui/policy.go (LGPL-3.0).
package controller

import (
	"fmt"
	"math"
	"strings"
)

// StopRule is one typed comparison over verified audit fields. Rules are
// declarative data, never executable code.
type chanshuiPolicy struct {
	Protocol      string         `json:"protocol"`
	Timeout       int            `json:"timeout"`
	Sections      []string       `json:"sections"`
	StopCondition *StopCondition `json:"stop_condition,omitempty"`
}

func (c *chanshuiPolicy) Normalize(model string) error {
	if c.Protocol == "" {
		c.Protocol = "auto"
	}
	switch c.Protocol {
	case "auto", "chat", "anthropic", "openai":
	default:
		return fmt.Errorf("unsupported audit protocol")
	}
	if c.Timeout == 0 {
		c.Timeout = 360
	}
	if c.Timeout < 10 || c.Timeout > 600 {
		return fmt.Errorf("audit timeout must be between 10 and 600 seconds")
	}
	if strings.TrimSpace(model) == "" {
		return fmt.Errorf("missing audit model")
	}
	if c.Sections == nil {
		c.Sections = []string{"fingerprint"}
	}
	allowed := map[string]bool{"fingerprint": true, "iq": true, "thinking": true, "vision": true, "token_inflation": true, "cache": true, "knowledge": true, "tools": true, "web": true, "injection": true}
	for _, section := range c.Sections {
		if !allowed[section] {
			return fmt.Errorf("unsupported audit section")
		}
	}
	if len(c.Sections) == 1 && c.Sections[0] == "thinking" && !strings.HasPrefix(model, "claude-") {
		return fmt.Errorf("thinking-only audits require a Claude model")
	}
	return normalizeStopCondition(c)
}

type StopRule struct {
	Type      string   `json:"type"`
	Threshold *float64 `json:"threshold,omitempty"`
	Section   string   `json:"section,omitempty"`
	Status    string   `json:"status,omitempty"`
}

// StopCondition combines rules with any/all matching.
type StopCondition struct {
	Match         string     `json:"match"`
	ExpectedModel string     `json:"expected_model,omitempty"`
	Rules         []StopRule `json:"rules"`
}

// auditDecision is the outcome of evaluating a completed audit against a policy.
type auditDecision struct {
	Status string `json:"status"`
	Reason string `json:"reason"`
}

func normalizeStopCondition(c *chanshuiPolicy) error {
	if c.StopCondition == nil {
		c.StopCondition = &StopCondition{Match: "any", Rules: []StopRule{{Type: "fingerprint_mismatch"}}}
	}
	p := c.StopCondition
	if p.Match == "" {
		p.Match = "any"
	}
	p.ExpectedModel = strings.TrimSpace(p.ExpectedModel)
	if p.Match != "any" && p.Match != "all" {
		return fmt.Errorf("stop condition match must be any or all")
	}
	if len(p.Rules) == 0 || len(p.Rules) > 10 {
		return fmt.Errorf("configure between 1 and 10 stop conditions")
	}
	hasSection := func(section string) bool {
		if len(c.Sections) == 0 {
			return true
		}
		for _, s := range c.Sections {
			if s == section {
				return true
			}
		}
		return false
	}
	for i := range p.Rules {
		r := &p.Rules[i]
		switch r.Type {
		case "fingerprint_mismatch":
			if !hasSection("fingerprint") {
				return fmt.Errorf("fingerprint stop condition requires the fingerprint section")
			}
		case "total_score_below":
			if r.Threshold == nil || math.IsNaN(*r.Threshold) || math.IsInf(*r.Threshold, 0) || *r.Threshold < 0 || *r.Threshold > 100 {
				return fmt.Errorf("total-score threshold must be between 0 and 100")
			}
			if len(c.Sections) == 1 && c.Sections[0] == "knowledge" {
				return fmt.Errorf("knowledge cutoff is not a scored section")
			}
		case "section_status":
			allowed := map[string]bool{"tools": true, "web": true, "cache": true, "injection": true, "knowledge": true, "token_inflation": true, "vision": true}
			r.Status = strings.TrimSpace(r.Status)
			if !allowed[r.Section] || !hasSection(r.Section) {
				return fmt.Errorf("status condition requires its selected supported section")
			}
			if r.Status == "" || len(r.Status) > 64 || strings.ContainsAny(r.Status, "\r\n") {
				return fmt.Errorf("section status must be a non-empty literal value")
			}
		default:
			return fmt.Errorf("unsupported stop condition")
		}
	}
	return nil
}

func auditObject(v any) map[string]any { o, _ := v.(map[string]any); return o }

func probeIncomplete(data map[string]any, section string) bool {
	probes, _ := data["probes"].([]any)
	for _, p := range probes {
		o := auditObject(p)
		id, _ := o["id"].(string)
		status, _ := o["status"].(string)
		if section != "" && id != section {
			continue
		}
		if status == "queued" || status == "running" || status == "error" || status == "failed" {
			return true
		}
	}
	return false
}

// EvaluateStopCondition decides a completed audit against the plan's policy.
// Rules are typed comparisons over verified API fields, never executable code.
// A known stop condition can pause immediately; missing evidence cannot recover.
func evaluateChanshuiStopCondition(modelID string, c chanshuiPolicy, data map[string]any) auditDecision {
	copy := c
	if err := copy.Normalize(modelID); err != nil {
		return auditDecision{Status: "unknown", Reason: "audit_result_invalid"}
	}
	p := copy.StopCondition
	verdict := auditObject(data["verdict"])
	matched, known := 0, 0
	reasons := make([]string, 0, len(p.Rules))
	for _, r := range p.Rules {
		hit, available := false, false
		switch r.Type {
		case "fingerprint_mismatch":
			candidate, _ := auditObject(verdict["fingerprint"])["top_model"].(string)
			expected := p.ExpectedModel
			if expected == "" {
				expected = modelID
			}
			if strings.TrimSpace(candidate) != "" && !probeIncomplete(data, "fingerprint") {
				available = true
				hit = !strings.EqualFold(strings.TrimSpace(candidate), strings.TrimSpace(expected))
				if hit {
					reasons = append(reasons, "fingerprint_mismatch")
				}
			}
		case "total_score_below":
			total := auditObject(verdict["total"])
			score, ok := total["score"].(float64)
			iqIncomplete, _ := auditObject(verdict["iq"])["complete"].(bool)
			_, hasIQ := auditObject(verdict["iq"])["complete"]
			if ok && score >= 0 && score <= 100 && !probeIncomplete(data, "") && (!hasIQ || iqIncomplete) {
				available = true
				hit = score < *r.Threshold
				if hit {
					reasons = append(reasons, "score_below_threshold")
				}
			}
		case "section_status":
			status, _ := auditObject(verdict[r.Section])["status"].(string)
			status = strings.TrimSpace(status)
			if status != "" && !probeIncomplete(data, r.Section) {
				hit = strings.EqualFold(status, r.Status)
				unknown := status == "unknown" || status == "queued" || status == "running" || status == "skipped" || status == "error"
				available = hit || !unknown
				if hit {
					reasons = append(reasons, "section_status_matched")
				}
			}
		}
		if available {
			known++
			if hit {
				matched++
			}
		}
	}
	if (p.Match == "any" && matched > 0) || (p.Match == "all" && matched == len(p.Rules)) {
		return auditDecision{Status: "degraded", Reason: strings.Join(reasons, ",")}
	}
	if known < len(p.Rules) {
		return auditDecision{Status: "unknown", Reason: "evidence_missing"}
	}
	return auditDecision{Status: "passed", Reason: "rules_clear"}
}
