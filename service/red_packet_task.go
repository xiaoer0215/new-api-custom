package service

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

const redPacketExpiryTaskType = "red_packet_expiry"

type redPacketExpiryTaskHandler struct{}

func (redPacketExpiryTaskHandler) Type() string            { return redPacketExpiryTaskType }
func (redPacketExpiryTaskHandler) Enabled() bool           { return common.IsMasterNode }
func (redPacketExpiryTaskHandler) Interval() time.Duration { return time.Minute }
func (redPacketExpiryTaskHandler) NewPayload() any         { return nil }

func (redPacketExpiryTaskHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	if ctx.Err() != nil {
		_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusFailed, nil, ctx.Err().Error())
		return
	}
	now := common.GetTimestamp()
	if err := model.ActivateDueRedPackets(now); err != nil {
		_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusFailed, nil, err.Error())
		return
	}
	count, err := model.ExpireDueRedPackets(now)
	if err != nil {
		_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusFailed, nil, err.Error())
		return
	}
	_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, map[string]int{"expired": count}, "")
}

func init() {
	RegisterSystemTaskHandler(redPacketExpiryTaskHandler{})
}
