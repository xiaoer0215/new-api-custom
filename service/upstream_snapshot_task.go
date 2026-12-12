package service

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

// Sampling reads saved channel data only. Use a shared time bucket to dedupe
// scheduled snapshots even when two master nodes run the same tick.
func StartUpstreamSnapshotTask() {
	if !common.IsMasterNode {
		return
	}
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for tick := range ticker.C {
			ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
			err := model.SampleUpstreamBalances(ctx, tick.Truncate(5*time.Minute))
			cancel()
			if err != nil {
				common.SysError(common.LogText("upstream balance snapshot: %v", err))
			}
		}
	}()
}
