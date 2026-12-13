package model

import (
	"context"
	"github.com/QuantumNous/new-api/common"
	"time"
)

type ChannelCacheUsage struct {
	Read  int64 `json:"read"`
	Input int64 `json:"input"`
}

func ChannelCacheReport(ctx context.Context, now time.Time) (map[string]map[int]ChannelCacheUsage, error) {
	starts := map[string]int64{"today": time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).Unix(), "1h": now.Add(-time.Hour).Unix(), "5h": now.Add(-5 * time.Hour).Unix(), "24h": now.Add(-24 * time.Hour).Unix()}
	result := make(map[string]map[int]ChannelCacheUsage)
	for k := range starts {
		result[k] = map[int]ChannelCacheUsage{}
	}
	rows, err := LOG_DB.WithContext(ctx).Table("logs").Select("channel_id, created_at, prompt_tokens, other").Where("type = ? AND channel_id > 0 AND created_at BETWEEN ? AND ?", LogTypeConsume, min(starts["today"], starts["24h"]), now.Unix()).Rows()
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int
		var timestamp, prompt int64
		var other []byte
		if err := rows.Scan(&id, &timestamp, &prompt, &other); err != nil {
			return nil, err
		}
		var meta struct {
			Read    *int64 `json:"cache_tokens"`
			Input   int64  `json:"input_tokens_total"`
			Claude  bool   `json:"claude"`
			Write   int64  `json:"cache_write_tokens"`
			Created int64  `json:"cache_creation_tokens"`
		}
		if common.Unmarshal(other, &meta) != nil || meta.Read == nil || *meta.Read < 0 || prompt < 0 {
			continue
		}
		input := meta.Input
		if input <= 0 {
			input = prompt
			if meta.Claude {
				input += *meta.Read + max(meta.Write, meta.Created, 0)
			}
		}
		if input <= 0 || input < *meta.Read {
			continue
		}
		for k, start := range starts {
			if timestamp < start {
				continue
			}
			v := result[k][id]
			v.Input += input
			v.Read += *meta.Read
			result[k][id] = v
		}
	}
	return result, rows.Err()
}
