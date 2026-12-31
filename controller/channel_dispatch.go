package controller

import (
	"context"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

// Keep diagnostics and credentials out of the admin response. The same
// eligibility checks drive the settings list and live load snapshots.
type dispatchChannel struct {
	ID             int      `json:"id"`
	Name           string   `json:"name"`
	Group          string   `json:"group"`
	Status         int      `json:"status"`
	Priority       int64    `json:"priority"`
	UpstreamRatio  *float64 `json:"upstream_ratio,omitempty"`
	PricingModel   string   `json:"pricing_model,omitempty"`
	TrafficBlocked bool     `json:"traffic_blocked"`
	BlockReason    string   `json:"block_reason,omitempty"`
}

func listDispatchChannels(ctx context.Context) ([]dispatchChannel, error) {
	var rows []model.Channel
	if err := model.DB.WithContext(ctx).
		Select([]string{
			"id", "name", "group", "status", "priority", "models", "model_mapping", "other_info",
		}).
		Order("id").Find(&rows).Error; err != nil {
		return nil, err
	}
	channels := make([]dispatchChannel, 0, len(rows))
	for i := range rows {
		ch := &rows[i]
		// Only expose the category. Diagnostic payloads can include upstream data.
		reason := ""
		if ch.Status == common.ChannelStatusEnabled {
			_, fused := model.GetChannelManualFuseState(ch.Id)
			_, limited := ch.GetMonitorTempBlockInfo()
			balance, _ := ch.GetMonitorBalance403Info()
			switch {
			case fused:
				reason = "manual_fuse"
			case limited:
				reason = "rate_limit_429"
			case balance.Blocked:
				reason = "balance_insufficient"
			case ch.GetPriority() < 0:
				reason = "priority_blocked"
			case ch.IsMonitorManuallyBlocked():
				reason = "manual_block"
			}
		}
		item := dispatchChannel{
			ID: ch.Id, Name: ch.Name, Group: ch.Group,
			Status: ch.Status, Priority: ch.GetPriority(),
			TrafficBlocked: reason != "", BlockReason: reason,
		}
		if ratio, pricingModel, exists := model.GetChannelMonitorUpstreamRatio(ch); exists {
			item.UpstreamRatio = &ratio
			item.PricingModel = pricingModel
		}
		channels = append(channels, item)
	}
	return channels, nil
}

func GetDispatchSettings(c *gin.Context) {
	channels, err := listDispatchChannels(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	all := ratio_setting.GetGroupRatioCopy()
	for _, ch := range channels {
		for _, name := range strings.Split(ch.Group, ",") {
			if g := strings.TrimSpace(name); g != "" {
				all[g] = 1
			}
		}
	}
	groups := make([]string, 0, len(all))
	for name := range all {
		groups = append(groups, name)
	}
	sort.Strings(groups)
	common.ApiSuccess(c, gin.H{"policy": operation_setting.GetDispatchPolicy(), "channels": channels, "groups": groups})
}

var dispatchUpdateMu sync.Mutex

// initializeDispatchChannelEntries gives newly created channels neutral
// defaults while preserving all administrator-configured limits. Channel
// creation succeeds independently if this auxiliary option write fails.
func initializeDispatchChannelEntries(channelIDs []int) {
	if len(channelIDs) == 0 {
		return
	}
	dispatchUpdateMu.Lock()
	defer dispatchUpdateMu.Unlock()

	current := operation_setting.GetDispatchPolicy()
	channels := make(map[string]operation_setting.DispatchLimit, len(current.Channels)+len(channelIDs))
	for id, limit := range current.Channels {
		channels[id] = limit
	}
	changed := false
	for _, channelID := range channelIDs {
		if channelID <= 0 {
			continue
		}
		id := strconv.Itoa(channelID)
		if _, exists := channels[id]; exists {
			continue
		}
		channels[id] = operation_setting.DispatchLimit{}
		changed = true
	}
	if changed {
		updated := *current
		updated.Channels = channels
		raw, err := common.Marshal(updated)
		if err == nil {
			err = model.UpdateOptionsBulk(map[string]string{operation_setting.DispatchPolicyKey: string(raw)})
		}
		if err != nil {
			common.SysError(common.LogText("could not initialize neutral dispatch settings for new channels: %v", err))
		}
	}
	if err := reconcileAutomaticDispatchPoolsLocked(context.Background()); err != nil {
		common.SysError(common.LogText("could not reconcile automatic upstream quota pools: %v", err))
	}
}

func reconcileAutomaticDispatchPools(ctx context.Context) error {
	dispatchUpdateMu.Lock()
	defer dispatchUpdateMu.Unlock()
	return reconcileAutomaticDispatchPoolsLocked(ctx)
}

func reconcileAutomaticDispatchPoolsLocked(ctx context.Context) error {
	if model.DB == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var rows []struct {
		ID          int
		Type        int
		Key         string
		BaseURL     *string
		ChannelInfo model.ChannelInfo
	}
	if err := model.DB.WithContext(ctx).Model(&model.Channel{}).
		Select([]string{"id", "type", "key", "base_url", "channel_info"}).
		Order("id").Find(&rows).Error; err != nil {
		return err
	}
	identities := make([]operation_setting.DispatchUpstreamIdentity, 0, len(rows))
	for _, row := range rows {
		baseURL := ""
		if row.BaseURL != nil {
			baseURL = *row.BaseURL
		}
		identities = append(identities, operation_setting.DispatchUpstreamIdentity{
			ChannelID: row.ID,
			Type:      row.Type,
			BaseURL:   baseURL,
			Key:       row.Key,
			MultiKey:  row.ChannelInfo.IsMultiKey,
		})
	}
	updated, changed := operation_setting.ReconcileAutomaticDispatchPools(operation_setting.GetDispatchPolicy(), identities)
	if !changed {
		return nil
	}
	raw, err := common.Marshal(updated)
	if err != nil {
		return err
	}
	return model.UpdateOptionsBulk(map[string]string{operation_setting.DispatchPolicyKey: string(raw)})
}

func SaveDispatchSettings(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<20)
	raw, err := c.GetRawData()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	p, err := operation_setting.ParseDispatchPolicy(string(raw))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var required struct {
		Enabled  *bool                                      `json:"enabled"`
		Channels map[string]operation_setting.DispatchLimit `json:"channels"`
		Pools    map[string]operation_setting.DispatchLimit `json:"pools"`
	}
	if common.Unmarshal(raw, &required) != nil || required.Enabled == nil || required.Channels == nil || required.Pools == nil {
		common.ApiErrorMsg(c, "Incomplete dispatch settings")
		return
	}
	data, err := common.Marshal(p)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	dispatchUpdateMu.Lock()
	defer dispatchUpdateMu.Unlock()
	if err = model.UpdateOptionsBulk(map[string]string{operation_setting.DispatchPolicyKey: string(data)}); err != nil {
		common.ApiError(c, err)
		return
	}
	if err = reconcileAutomaticDispatchPoolsLocked(c.Request.Context()); err != nil {
		common.ApiError(c, err)
		return
	}
	if err = model.RefreshDispatchPrices(c.Request.Context(), operation_setting.GetDispatchPolicy()); err != nil {
		common.SysError("dispatch policy saved, price state refresh failed: " + err.Error())
	}
	common.ApiSuccess(c, operation_setting.GetDispatchPolicy())
}

func GetDispatchPool(c *gin.Context) {
	p := operation_setting.GetDispatchPolicy()
	name := c.Query("name")
	if _, ok := p.Pools[name]; !ok || name == "" {
		c.Status(http.StatusNotFound)
		return
	}
	result, err := model.GetDispatchPoolSummary(c.Request.Context(), p, name)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, result)
}

func GetDispatchStatus(c *gin.Context) {
	p := operation_setting.GetDispatchPolicy()
	view := *p
	if p.Enabled {
		channels, err := listDispatchChannels(c.Request.Context())
		if err != nil {
			common.ApiError(c, err)
			return
		}
		// Saved channel limits are overrides, not a membership list. Never
		// write implicit limits back or discard overrides for paused channels.
		view.Channels = make(map[string]operation_setting.DispatchLimit, len(channels))
		for _, ch := range channels {
			if ch.Status != common.ChannelStatusEnabled || ch.TrafficBlocked {
				continue
			}
			if len(p.Groups) > 0 && !slices.ContainsFunc(strings.Split(ch.Group, ","), func(group string) bool {
				return p.Applies(strings.TrimSpace(group))
			}) {
				continue
			}
			id := strconv.Itoa(ch.ID)
			view.Channels[id] = p.Channels[id]
		}
	}
	rejections, traces := model.DispatchEvents(strings.TrimSpace(c.Query("request_id")))
	common.ApiSuccess(c, gin.H{"rejections": rejections, "traces": traces, "rates": model.DispatchPriceSnapshot(&view), "capacity": model.DispatchCapacitySnapshot(&view)})
}
