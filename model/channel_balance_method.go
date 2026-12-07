package model

import (
	"context"
	"encoding/json"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"gorm.io/gorm"
)

// MonitorBalanceProtocol returns a supported single-key balance protocol.
func (ch *Channel) MonitorBalanceProtocol() string {
	if ch.ChannelInfo.IsMultiKey || ch.Type == constant.ChannelTypeTaskPlugin || constant.IsAdvancedCustomChannel(ch.Type) {
		return ""
	}
	var settings dto.ChannelSettings
	if ch.Setting != nil && *ch.Setting != "" {
		if err := common.UnmarshalJsonStr(*ch.Setting, &settings); err != nil {
			return ""
		}
	}
	switch settings.BalanceQueryMethod {
	case "sub2api", "newapi":
		return settings.BalanceQueryMethod
	case "", "openai": // Old OpenAI overrides now follow the channel provider.
		switch ch.Type {
		case constant.ChannelTypeSub2API:
			return "sub2api"
		case constant.ChannelTypeNewAPI:
			return "newapi"
		}
	}
	return ""
}

// Save only if the channel still matches the snapshot used for the network request.
func SaveDetectedBalanceMethod(ctx context.Context, probed *Channel, method string) (bool, error) {
	written := false
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var stored Channel
		if err := lockForUpdate(tx).First(&stored, probed.Id).Error; err != nil {
			return err
		}
		setting := func(ch *Channel) string {
			if ch.Setting == nil {
				return ""
			}
			return *ch.Setting
		}
		if stored.Status != common.ChannelStatusEnabled || stored.ChannelInfo.IsMultiKey ||
			stored.Type != probed.Type || stored.Key != probed.Key || stored.GetBaseURL() != probed.GetBaseURL() ||
			setting(&stored) != setting(probed) {
			return nil
		}
		settings := map[string]json.RawMessage{}
		if raw := setting(&stored); raw != "" {
			if err := common.UnmarshalJsonStr(raw, &settings); err != nil {
				return err
			}
		}
		if settings == nil {
			settings = map[string]json.RawMessage{}
		}
		value, err := common.Marshal(method)
		if err != nil {
			return err
		}
		settings["balance_query_method"] = value
		data, err := common.Marshal(settings)
		if err != nil {
			return err
		}
		if err := tx.Model(&stored).UpdateColumn("setting", string(data)).Error; err != nil {
			return err
		}
		written = true
		return bumpSyncTopic(tx, SyncTopicChannels)
	})
	return written && err == nil, err
}
