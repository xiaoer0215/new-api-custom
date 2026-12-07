package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func DetectChannelBalanceMethods(c *gin.Context) {
	task, created, err := service.EnqueueSystemTask(model.SystemTaskTypeDetectBalanceMethod, nil)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if created {
		recordManageAudit(c, "channel.balance.detect", map[string]any{"task_id": task.TaskID})
	}
	common.ApiSuccess(c, gin.H{"started": created, "task_id": task.TaskID})
}

type detectBalanceMethodHandler struct{}

func (detectBalanceMethodHandler) Type() string { return model.SystemTaskTypeDetectBalanceMethod }

func (detectBalanceMethodHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	report := service.NewSystemTaskProgressReporter(task, runnerID)
	counts := map[string]int{"configured": 0, "unmatched": 0, "skipped": 0, "failed": 0}
	channels, err := model.GetAllChannels(0, 0, true, false)
	if err == nil {
		report(0, len(channels))
		for index, channel := range channels {
			if err = ctx.Err(); err != nil {
				break
			}
			outcome, detectErr := detectChannelBalanceMethod(ctx, channel)
			if detectErr != nil {
				counts["failed"]++
			} else {
				counts[outcome]++
			}
			report(index+1, len(channels))
		}
	}
	if counts["configured"] > 0 {
		model.InitChannelCache()
	}
	status := model.SystemTaskStatusSucceeded
	if err != nil {
		status = model.SystemTaskStatusFailed
	}
	finishSystemTaskHandler(task, runnerID, status, counts, err)
}

func detectChannelBalanceMethod(ctx context.Context, channel *model.Channel) (string, error) {
	if channel.Status != common.ChannelStatusEnabled || channel.ChannelInfo.IsMultiKey ||
		channel.Type == constant.ChannelTypeTaskPlugin || constant.IsAdvancedCustomChannel(channel.Type) ||
		channel.BaseURL == nil || *channel.BaseURL == "" || strings.TrimSpace(channel.Key) == "" {
		return "skipped", nil
	}
	var settings dto.ChannelSettings
	if channel.Setting != nil && *channel.Setting != "" {
		if err := common.UnmarshalJsonStr(*channel.Setting, &settings); err != nil {
			return "", err
		}
	}
	// Composite provider credentials cannot be used as a bearer token.
	if (settings.BalanceQueryMethod != "" && settings.BalanceQueryMethod != "openai") || strings.ContainsAny(channel.Key, "\r\n{}|") {
		return "skipped", nil
	}
	get, err := newBalanceProbe(ctx, channel, settings)
	if err != nil {
		return "", err
	}
	for _, protocol := range []struct {
		name string
		read func(balanceGET) (float64, error)
	}{{"newapi", readNewAPIBalance}, {"sub2api", readSub2APIBalance}} {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		balance, err := protocol.read(get)
		if err != nil || math.IsNaN(balance) || math.IsInf(balance, 0) {
			continue
		}
		written, err := model.SaveDetectedBalanceMethod(ctx, channel, protocol.name)
		if err != nil || !written {
			return "skipped", err
		}
		return "configured", nil
	}
	return "unmatched", nil
}

func newBalanceProbe(ctx context.Context, channel *model.Channel, settings dto.ChannelSettings) (balanceGET, error) {
	base := strings.TrimRight(channel.GetBaseURL(), "/")
	client, err := service.GetHttpClientWithProxySettings(settings.Proxy, settings)
	if err != nil {
		return nil, err
	}
	probe := *client
	probe.Timeout = 5 * time.Second
	probe.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return func(path string, authenticated bool) ([]byte, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+path, nil)
		if err != nil {
			return nil, err
		}
		if authenticated {
			req.Header = GetAuthHeader(channel.Key)
		}
		resp, err := probe.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("balance endpoint returned %d", resp.StatusCode)
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, maxAdvancedCustomBalanceResponseBytes+1))
		if len(body) > maxAdvancedCustomBalanceResponseBytes {
			return nil, errors.New("balance response too large")
		}
		return body, err
	}, nil
}
