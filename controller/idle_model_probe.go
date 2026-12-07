package controller

import (
	"context"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

type idleModelProbeHandler struct{}

func (idleModelProbeHandler) Type() string { return model.SystemTaskTypeIdleModelProbe }
func (idleModelProbeHandler) Enabled() bool {
	return operation_setting.GetMonitorSetting().IdleModelProbeEnabled && perf_metrics_setting.GetSetting().Enabled
}
func (idleModelProbeHandler) Interval() time.Duration {
	return time.Duration(operation_setting.GetMonitorSetting().IdleModelProbeHours) * time.Hour
}
func (idleModelProbeHandler) NewPayload() any { return nil }

type idleProbeCounts struct {
	Succeeded int `json:"succeeded"`
	Failed    int `json:"failed"`
	Skipped   int `json:"skipped"`
}

func hasIdleProbePrice(name string) bool {
	if billing_setting.GetBillingMode(name) == billing_setting.BillingModeTieredExpr {
		expr, ok := billing_setting.GetBillingExpr(name)
		return ok && strings.TrimSpace(expr) != ""
	}
	_, fixed := ratio_setting.GetModelPrice(name, false)
	return fixed || ratio_setting.HasMatchingModelRatio(name)
}

func (h idleModelProbeHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	counts, err := h.probe(ctx, service.NewSystemTaskProgressReporter(task, runnerID))
	status := model.SystemTaskStatusSucceeded
	if err != nil {
		status = model.SystemTaskStatusFailed
	}
	finishSystemTaskHandler(task, runnerID, status, counts, err)
}

func (h idleModelProbeHandler) probe(ctx context.Context, report func(int, int)) (idleProbeCounts, error) {
	var counts idleProbeCounts
	if !h.Enabled() {
		return counts, nil
	}
	interval := h.Interval()
	active, err := perfmetrics.ModelsWithRecentRequests(ctx, time.Now().Add(-interval).Unix())
	if err != nil {
		return counts, err
	}
	groups := make(map[string][]string)
	selectable := service.GetSelectableGroups("")
	for _, item := range model.GetPricing() {
		if !item.Available || !hasIdleProbePrice(item.ModelName) {
			continue
		}
		for _, group := range item.EnableGroup {
			if slices.Contains(selectable, group) {
				groups[item.ModelName] = append(groups[item.ModelName], group)
			}
		}
	}
	userID := 0
	names := slices.Sorted(maps.Keys(groups))
	for index, name := range names {
		if err := ctx.Err(); err != nil {
			return counts, err
		}
		if !h.Enabled() {
			break
		}
		report(index, len(names))
		if active[name] || !hasIdleProbePrice(name) {
			counts.Skipped++
			continue
		}
		hasTraffic, err := model.ModelHasRequestsSince(ctx, name, time.Now().Add(-interval).Unix())
		if err != nil {
			return counts, err
		}
		if hasTraffic {
			counts.Skipped++
			continue
		}
		slices.Sort(groups[name])
		probed := false
		for _, group := range groups[name] {
			if !service.IsUserSelectableGroup("", group) {
				continue
			}
			ch, err := model.GetRandomSatisfiedChannel(group, name, 0, nil)
			if err != nil {
				return counts, err
			}
			if ch == nil || !supportsChannelTest(ch.Type) || model.IsChannelMonitorChannelFused(ch.Id) || model.IsChannelMonitorBalanceBlocked(ch.Id) {
				continue
			}
			if userID == 0 {
				userID, err = resolveChannelTestUserID(nil)
				if err != nil {
					return counts, err
				}
			}
			started := time.Now()
			stream := shouldUseStreamForAutomaticChannelTest(ch)
			probeCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
			result := testChannelInGroup(probeCtx, ch, userID, group, name, "", stream, false)
			cancel()
			if err := ctx.Err(); err != nil {
				return counts, err
			}
			elapsed := time.Since(started)
			success := result.localErr == nil && result.newAPIError == nil
			perfmetrics.Record(perfmetrics.Sample{Model: name, Group: group, LatencyMs: elapsed.Milliseconds(), Success: success})
			if success {
				counts.Succeeded++
			} else {
				counts.Failed++
				recordChannelTestFailure(channelTestExecution{modelName: name, result: result}, ch, userID, stream, int(elapsed.Seconds()))
			}
			probed = true
			break
		}
		if !probed {
			counts.Skipped++
		}
	}
	report(counts.Succeeded+counts.Failed+counts.Skipped, len(names))
	return counts, nil
}
