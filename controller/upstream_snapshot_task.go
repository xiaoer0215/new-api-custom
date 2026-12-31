package controller

import (
	"context"
	"errors"
	"math"
	"net/url"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"golang.org/x/sync/errgroup"
)

// Warm persisted holds before accepting requests. Polling is independent of
// relay traffic so a price-blocked channel can recover without live requests.
func startDispatchPriceMonitor() {
	current := operation_setting.GetDispatchPolicy()
	if current.Enabled && current.PriceEnabled {
		if err := model.RefreshDispatchPrices(context.Background(), current); err != nil {
			common.SysError(common.LogText("loading upstream price holds: %v", err))
		}
	}
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for ; ; <-ticker.C {
			policy := operation_setting.GetDispatchPolicy()
			if !policy.Enabled || !policy.PriceEnabled {
				continue
			}
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			if err := model.RefreshDispatchPrices(ctx, policy); err != nil {
				common.SysError(common.LogText("syncing upstream price holds: %v", err))
			} else if common.IsMasterNode {
				if err := model.SampleDispatchBillGuards(ctx, policy); err != nil {
					common.SysError(common.LogText("checking confirmed upstream expenses: %v", err))
				}
				if err := sampleDispatchPrices(ctx, policy); err != nil {
					common.SysError(common.LogText("saving upstream price observations: %v", err))
				}
			}
			cancel()
		}
	}()
}

func sampleDispatchPrices(ctx context.Context, policy *operation_setting.DispatchPolicy) error {
	ids := make([]int, 0)
	for key, limit := range policy.Channels {
		if limit.MaxRate > 0 && limit.PriceBasis == "" {
			id, _ := strconv.Atoi(key)
			ids = append(ids, id)
		}
	}
	// One probe for channels sharing a provider, base URL and credential.
	sources := make(map[string][]*model.Channel)
	now := time.Now().Unix()
	for len(ids) > 0 {
		n := min(len(ids), 500)
		var channels []model.Channel
		if err := model.DB.WithContext(ctx).Where("id IN ? AND status = ?", ids[:n], common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
			return err
		}
		ids = ids[n:]
		for i := range channels {
			ch := &channels[i]
			if ch.IsMonitorManuallyBlocked() || ch.GetPriority() < 0 || !model.DispatchPriceDue(ch, now) ||
				(len(policy.Groups) > 0 && !slices.ContainsFunc(ch.GetGroups(), policy.Applies)) {
				continue
			}
			source := model.DispatchPriceSource(ch)
			sources[source] = append(sources[source], ch)
		}
	}
	var probes errgroup.Group
	probes.SetLimit(4)
	for _, channels := range sources {
		if ctx.Err() != nil {
			break
		}
		probes.Go(func() error {
			if err := ctx.Err(); err != nil {
				return err
			}
			ch := channels[0]
			kind := ch.MonitorBalanceProtocol()
			base := upstreamRateBase(ch, kind)
			status := "unsupported"
			var observation upstreamRateReading
			var retryAfter time.Duration
			if base != nil && model.DispatchPriceSource(ch) != "" {
				probeCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
				get, err := upstreamRateGetter(probeCtx, ch, base, kind)
				if err == nil {
					observation, err = readUpstreamRate(kind, get, false)
				}
				cancel()
				switch {
				case err != nil:
					status = "unavailable"
					var rateErr *balanceHTTPError
					if errors.As(err, &rateErr) {
						retryAfter = max(5*time.Minute, rateErr.retryAfter)
					}
				case observation.effective == nil:
					status = "unknown"
				default:
					status = "current"
				}
			}
			var result error
			for _, member := range channels {
				if err := ctx.Err(); err != nil {
					return err
				}
				if err := model.RecordDispatchPrice(ctx, member, observation.effective, status, retryAfter); err != nil {
					result = err
					continue
				}
				if observation.effective != nil {
					err := model.RecordObservedUpstreamRate(ctx, model.ObservedUpstreamRate{
						ChannelID: member.Id, ChannelName: member.Name, GroupName: observation.GroupName,
						Origin: (&url.URL{Scheme: base.Scheme, Host: base.Host}).String(), Rate: *observation.effective,
					})
					if err != nil {
						result = err
					}
				}
			}
			return result
		})
	}
	return probes.Wait()
}

func refreshMonitoredBalance(ctx context.Context, channel *model.Channel, protocol string) (float64, error) {
	get, err := newBalanceProbe(ctx, channel, channel.GetSetting())
	if err != nil {
		return 0, errors.New("balance query unavailable")
	}
	var read func(balanceGET) (float64, error)
	switch protocol {
	case "newapi":
		read = readNewAPIBalance
	case "sub2api":
		read = readSub2APIBalance
	case "openai":
		read = readOpenAIBalance
	default:
		return 0, errors.New("unsupported balance protocol")
	}
	balance, err := read(get)
	if err != nil || math.IsNaN(balance) || math.IsInf(balance, 0) {
		return 0, errors.New("upstream balance query failed")
	}
	_, err = model.UpdateChannelBalanceDetail(channel.Id, func(_ *model.ChannelBalanceDetail) (*model.ChannelBalanceDetail, *float64) {
		return &model.ChannelBalanceDetail{BalanceResult: jsplugin.BalanceResult{Amount: &balance, Currency: "USD"}}, &balance
	})
	return balance, err
}

// Scheduled snapshots can also refresh an existing OpenAI balance. This does
// not opt those channels into outage recovery or protocol detection.
func refreshScheduledBalance(ctx context.Context, channel *model.Channel) error {
	if channel.Status != common.ChannelStatusEnabled || channel.ChannelInfo.IsMultiKey || channel.IsMonitorManuallyBlocked() || channel.GetPriority() < 0 {
		return nil
	}
	protocol := channel.MonitorBalanceProtocol()
	if protocol == "" {
		if channel.Type != constant.ChannelTypeOpenAI && channel.Type != constant.ChannelTypeCustom {
			return nil
		}
		var settings dto.ChannelSettings
		if channel.Setting != nil && *channel.Setting != "" {
			if err := common.UnmarshalJsonStr(*channel.Setting, &settings); err != nil {
				return errors.New("invalid channel balance settings")
			}
		}
		if settings.BalanceQueryMethod != "openai" && (settings.BalanceQueryMethod != "" || channel.BalanceUpdatedTime <= 0) {
			return nil
		}
		protocol = "openai"
	}
	_, err := refreshMonitoredBalance(ctx, channel, protocol)
	return err
}

func StartUpstreamSnapshotTask() {
	if common.IsMasterNode {
		if err := reconcileAutomaticDispatchPools(context.Background()); err != nil {
			common.SysError(common.LogText("could not reconcile automatic upstream quota pools during startup: %v", err))
		}
	}
	startDispatchPriceMonitor()
	if !common.IsMasterNode {
		return
	}
	startUpstreamCostSampler()
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			now := time.Now()
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			if err := sampleSub2APIActualUsageForChannels(ctx, now); err != nil {
				common.SysError(common.LogText("Sub2API actual-cost sampling failed: %v", err))
			}
			if err := sampleOpenAIUsageForChannels(ctx, now); err != nil {
				common.SysError(common.LogText("OpenAI cumulative-cost sampling failed: %v", err))
			}
			cancel()
			<-ticker.C
		}
	}()
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for ; ; <-ticker.C {
			ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
			if err := sampleActiveUpstreamUsageForChannels(ctx, time.Now()); err != nil {
				common.SysError(common.LogText("active upstream cost sampling failed: %v", err))
			}
			cancel()
		}
	}()
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for ; ; <-ticker.C {
			var channels []model.Channel
			cutoff := time.Now().Add(-5 * time.Minute).Unix()
			err := model.DB.Where("status = ? AND (balance_updated_time IS NULL OR balance_updated_time <= ?)", common.ChannelStatusEnabled, cutoff).Find(&channels).Error
			if err != nil {
				common.SysError(common.LogText("loading upstream balance channels: %v", err))
			}
			for i := range channels {
				channel := &channels[i]
				ctx, cancel := context.WithTimeout(context.Background(), balanceQueryTimeout)
				err := refreshScheduledBalance(ctx, channel)
				cancel()
				if err != nil {
					recordBuiltinBalance(channel, channelBalanceResult{}, err)
				}
			}
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			if err := reconcileAutomaticDispatchPools(ctx); err != nil {
				common.SysError(common.LogText("reconciling automatic upstream quota pools: %v", err))
			}
			err = model.SampleUpstreamBalances(ctx, time.Now().Truncate(5*time.Minute))
			cancel()
			if err != nil {
				common.SysError(common.LogText("upstream balance snapshot: %v", err))
			}
		}
	}()
}
