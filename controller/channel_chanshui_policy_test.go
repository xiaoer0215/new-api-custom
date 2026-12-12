package controller

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestChanshuiCombinedRules(t *testing.T) {
	threshold := 80.0
	for _, tc := range []struct {
		match    string
		score    float64
		complete bool
		want     string
	}{
		{"any", 80, true, "degraded"},
		{"all", 80, true, "passed"},
		{"all", 79, true, "degraded"},
		{"all", 79, false, "unknown"},
		{"any", 79, false, "degraded"},
	} {
		policy := chanshuiPolicy{Sections: []string{}, StopCondition: &StopCondition{
			Match: tc.match, Rules: []StopRule{
				{Type: "section_status", Section: "injection", Status: "detected"},
				{Type: "total_score_below", Threshold: &threshold},
			},
		}}
		data := map[string]any{"verdict": map[string]any{
			"injection": map[string]any{"status": "detected"},
			"iq":        map[string]any{"complete": tc.complete},
			"total":     map[string]any{"score": tc.score},
		}}
		require.Equal(t, tc.want, evaluateChanshuiStopCondition("model", policy, data).Status)
	}
}
