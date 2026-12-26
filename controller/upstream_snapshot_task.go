package controller

import (
	"context"
	"errors"
	"math"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
)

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
			err = model.SampleUpstreamBalances(ctx, time.Now().Truncate(5*time.Minute))
			cancel()
			if err != nil {
				common.SysError(common.LogText("upstream balance snapshot: %v", err))
			}
		}
	}()
}
