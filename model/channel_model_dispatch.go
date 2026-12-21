package model

import (
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

// These short-lived blocks protect a channel/model after a confirmed upstream
// protocol mismatch. They do not change channel configuration or database data.
var channelModelDispatchBlocks = struct {
	sync.RWMutex
	byChannel map[int]map[string]channelModelDispatchBlock
}{byChannel: make(map[int]map[string]channelModelDispatchBlock)}

type channelModelDispatchBlock struct {
	ModelName string
	Endpoint  string
	BlockedAt time.Time
	ExpiresAt time.Time
}

func channelModelDispatchKey(modelName string) string {
	return strings.TrimSpace(ratio_setting.RoutingMatchModelName(strings.TrimSpace(modelName)))
}

func BlockChannelMonitorModelDispatch(channelID int, modelName, endpoint string) {
	key := channelModelDispatchKey(modelName)
	if channelID <= 0 || key == "" || endpoint == "" {
		return
	}
	minutes := operation_setting.GetChannelMonitorSetting().DynamicPriorityWindowMinutes
	channelModelDispatchBlocks.Lock()
	defer channelModelDispatchBlocks.Unlock()
	now := time.Now()
	for id, models := range channelModelDispatchBlocks.byChannel {
		for name, block := range models {
			if !now.Before(block.ExpiresAt) {
				delete(models, name)
			}
		}
		if len(models) == 0 {
			delete(channelModelDispatchBlocks.byChannel, id)
		}
	}
	if channelModelDispatchBlocks.byChannel[channelID] == nil {
		channelModelDispatchBlocks.byChannel[channelID] = make(map[string]channelModelDispatchBlock)
	}
	channelModelDispatchBlocks.byChannel[channelID][key] = channelModelDispatchBlock{
		ModelName: strings.TrimSpace(modelName),
		Endpoint:  endpoint,
		BlockedAt: now,
		ExpiresAt: now.Add(time.Duration(minutes) * time.Minute),
	}
}

// ChannelMonitorModelDispatchEndpoint returns the endpoint a recovery test
// must exercise, or an empty string if dispatch is not paused for this model.
func ChannelMonitorModelDispatchEndpoint(channelID int, modelName string) string {
	if channelID <= 0 || modelName == "" {
		return ""
	}
	channelModelDispatchBlocks.RLock()
	defer channelModelDispatchBlocks.RUnlock()
	models := channelModelDispatchBlocks.byChannel[channelID]
	if len(models) == 0 {
		return ""
	}
	block, ok := models[channelModelDispatchKey(modelName)]
	if !ok || !time.Now().Before(block.ExpiresAt) {
		return ""
	}
	return block.Endpoint
}

// A test that began before the most recent failure cannot restore that failure.
func ResolveChannelMonitorModelDispatchBlock(channelID int, modelName string, probeStarted time.Time, endpoint string) {
	key := channelModelDispatchKey(modelName)
	channelModelDispatchBlocks.Lock()
	defer channelModelDispatchBlocks.Unlock()
	models := channelModelDispatchBlocks.byChannel[channelID]
	if block, ok := models[key]; ok && endpoint == block.Endpoint && !block.BlockedAt.After(probeStarted) {
		delete(models, key)
		if len(models) == 0 {
			delete(channelModelDispatchBlocks.byChannel, channelID)
		}
	}
}

func getChannelMonitorDispatchProbe(channelID int) (modelName, endpoint string) {
	now := time.Now()
	channelModelDispatchBlocks.RLock()
	defer channelModelDispatchBlocks.RUnlock()
	for _, block := range channelModelDispatchBlocks.byChannel[channelID] {
		if now.Before(block.ExpiresAt) && (modelName == "" || block.ModelName < modelName) {
			modelName, endpoint = block.ModelName, block.Endpoint
		}
	}
	return modelName, endpoint
}

// The monitor accepts a model search substring as well as an exact model.
// A channel is entirely paused only when all models in that view are blocked.
func channelMonitorPausedModels(channel *Channel, modelFilter string) ([]string, bool) {
	if channel == nil {
		return nil, false
	}
	if name, _ := getChannelMonitorDispatchProbe(channel.Id); name == "" {
		return nil, false
	}
	filter := strings.ToLower(strings.TrimSpace(modelFilter))
	modelCount := 0
	paused := make([]string, 0)
	for _, name := range channel.GetModels() {
		name = strings.TrimSpace(name)
		if name == "" || filter != "" && !strings.Contains(strings.ToLower(name), filter) {
			continue
		}
		modelCount++
		if ChannelMonitorModelDispatchEndpoint(channel.Id, name) != "" {
			paused = append(paused, name)
		}
	}
	sort.Strings(paused)
	return uniqueStrings(paused), modelCount > 0 && modelCount == len(paused)
}
