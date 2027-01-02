package model

import (
	"github.com/QuantumNous/new-api/common"
)

const channelTestTokenName = "模型测试"

func isChannelTestUsageLog(log *Log) bool {
	return log != nil && (log.TokenName == channelTestTokenName || isMarginChannelTest(log))
}

type usageAggregationKey struct {
	userID, tokenID, channelID int
	hour                       int64
	username, model, group     string
	node                       string
}

type usageMetrics struct {
	count, quota, tokenUsed int64
	prompt, completion      int64
}

func channelTestLogMetrics(log *Log) usageMetrics {
	return usageMetrics{count: 1, quota: int64(log.Quota), tokenUsed: int64(log.PromptTokens) + int64(log.CompletionTokens), prompt: int64(log.PromptTokens), completion: int64(log.CompletionTokens)}
}

func channelTestHour(timestamp int64) int64 {
	return timestamp - timestamp%3600
}

func loadChannelTestLogs(start, end int64, userID int, username string) ([]Log, error) {
	query := LOG_DB.Select("user_id, username, model_name, created_at, quota, prompt_tokens, completion_tokens, token_id, channel_id, "+commonGroupCol+", token_name, other").
		Where("type = ? AND created_at >= ? AND created_at <= ? AND (token_name = ? OR other LIKE ?)", LogTypeConsume, start, end, channelTestTokenName, "%channel_test%")
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	if username != "" {
		query = query.Where("username = ?", username)
	}
	var logs []Log
	if err := query.Find(&logs).Error; err != nil {
		return nil, err
	}
	filtered := logs[:0]
	for i := range logs {
		if isChannelTestUsageLog(&logs[i]) {
			filtered = append(filtered, logs[i])
		}
	}
	return filtered, nil
}

func subtractMetrics(target *usageMetrics, source usageMetrics) {
	target.count = max(0, target.count-source.count)
	target.quota = max(0, target.quota-source.quota)
	target.tokenUsed = max(0, target.tokenUsed-source.tokenUsed)
	target.prompt = max(0, target.prompt-source.prompt)
	target.completion = max(0, target.completion-source.completion)
}

func aggregateChannelTestLogs(logs []Log, key func(*Log) usageAggregationKey) map[usageAggregationKey]usageMetrics {
	result := make(map[usageAggregationKey]usageMetrics, len(logs))
	for i := range logs {
		rowKey := key(&logs[i])
		metrics := result[rowKey]
		row := channelTestLogMetrics(&logs[i])
		metrics.count += row.count
		metrics.quota += row.quota
		metrics.tokenUsed += row.tokenUsed
		metrics.prompt += row.prompt
		metrics.completion += row.completion
		result[rowKey] = metrics
	}
	return result
}

func subtractQuotaDataChannelTests(rows []*QuotaData, logs []Log, key func(*QuotaData) usageAggregationKey) {
	if len(rows) == 0 || len(logs) == 0 {
		return
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{userID: log.UserId, username: log.Username, model: log.ModelName, hour: channelTestHour(log.CreatedAt)}
	})
	for _, row := range rows {
		metrics := usageMetrics{count: int64(row.Count), quota: int64(row.Quota), tokenUsed: int64(row.TokenUsed)}
		subtractMetrics(&metrics, tests[key(row)])
		row.Count, row.Quota, row.TokenUsed = int(metrics.count), int(metrics.quota), int(metrics.tokenUsed)
	}
}

func subtractQuotaDataChannelTestsByModel(rows []*QuotaData, logs []Log) {
	if len(rows) == 0 || len(logs) == 0 {
		return
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{model: log.ModelName, hour: channelTestHour(log.CreatedAt)}
	})
	for _, row := range rows {
		metrics := usageMetrics{count: int64(row.Count), quota: int64(row.Quota), tokenUsed: int64(row.TokenUsed)}
		subtractMetrics(&metrics, tests[usageAggregationKey{model: row.ModelName, hour: row.CreatedAt}])
		row.Count, row.Quota, row.TokenUsed = int(metrics.count), int(metrics.quota), int(metrics.tokenUsed)
	}
}

func subtractQuotaDataChannelTestsByUsernameModel(rows []*QuotaData, logs []Log) {
	if len(rows) == 0 || len(logs) == 0 {
		return
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{userID: log.UserId, username: log.Username, model: log.ModelName, hour: channelTestHour(log.CreatedAt)}
	})
	for _, row := range rows {
		metrics := usageMetrics{count: int64(row.Count), quota: int64(row.Quota), tokenUsed: int64(row.TokenUsed)}
		subtractMetrics(&metrics, tests[usageAggregationKey{userID: row.UserID, username: row.Username, model: row.ModelName, hour: row.CreatedAt}])
		row.Count, row.Quota, row.TokenUsed = int(metrics.count), int(metrics.quota), int(metrics.tokenUsed)
	}
}

func subtractQuotaDataChannelTestsByUsernameHour(rows []*QuotaData, logs []Log) {
	if len(rows) == 0 || len(logs) == 0 {
		return
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{username: log.Username, hour: channelTestHour(log.CreatedAt)}
	})
	for _, row := range rows {
		metrics := usageMetrics{count: int64(row.Count), quota: int64(row.Quota), tokenUsed: int64(row.TokenUsed)}
		subtractMetrics(&metrics, tests[usageAggregationKey{username: row.Username, hour: row.CreatedAt}])
		row.Count, row.Quota, row.TokenUsed = int(metrics.count), int(metrics.quota), int(metrics.tokenUsed)
	}
}

func flowChannelTestNodeName(log *Log) string {
	var metadata struct {
		Admin struct {
			NodeName string `json:"node_name"`
		} `json:"admin_info"`
		Root struct {
			NodeName string `json:"node_name"`
		} `json:"root_info"`
	}
	if log.Other != "" && common.UnmarshalJsonStr(log.Other, &metadata) == nil {
		if metadata.Root.NodeName != "" {
			return metadata.Root.NodeName
		}
		return metadata.Admin.NodeName
	}
	return common.NodeName
}

func subtractFlowChannelTests(rows []*FlowQuotaData, logs []Log, role int) {
	if len(rows) == 0 || len(logs) == 0 {
		return
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		key := usageAggregationKey{model: log.ModelName, group: log.Group}
		if role < common.RoleAdminUser {
			key.tokenID = log.TokenId
			return key
		}
		key.userID, key.username, key.channelID = log.UserId, log.Username, log.ChannelId
		if role >= common.RoleRootUser {
			key.tokenID = log.TokenId
			key.node = flowChannelTestNodeName(log)
		}
		return key
	})
	for _, row := range rows {
		key := usageAggregationKey{model: row.ModelName, group: row.UseGroup}
		if role < common.RoleAdminUser {
			key.tokenID = row.TokenID
		} else {
			key.userID, key.username, key.channelID = row.UserID, row.Username, row.ChannelID
		}
		if role >= common.RoleRootUser {
			key.tokenID = row.TokenID
			key.node = row.NodeName
		}
		metrics := usageMetrics{count: int64(row.Count), quota: int64(row.Quota), tokenUsed: int64(row.TokenUsed)}
		subtractMetrics(&metrics, tests[key])
		row.Count, row.Quota, row.TokenUsed = int(metrics.count), int(metrics.quota), int(metrics.tokenUsed)
	}
}

func removeEmptyQuotaData(rows []*QuotaData) []*QuotaData {
	filtered := rows[:0]
	for _, row := range rows {
		if row != nil && (row.Count > 0 || row.Quota > 0 || row.TokenUsed > 0 || row.CacheReadTokens > 0 || row.CacheCreationTokens > 0) {
			filtered = append(filtered, row)
		}
	}
	return filtered
}

func subtractUsageHoursChannelTests(rows []UsageHour, logs []Log) []UsageHour {
	if len(rows) == 0 || len(logs) == 0 {
		return rows
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{hour: channelTestHour(log.CreatedAt)}
	})
	filtered := rows[:0]
	for _, row := range rows {
		metrics := usageMetrics{count: row.Count, quota: row.Quota, tokenUsed: row.TokenUsed}
		subtractMetrics(&metrics, tests[usageAggregationKey{hour: row.CreatedAt}])
		row.Count, row.Quota, row.TokenUsed = metrics.count, metrics.quota, metrics.tokenUsed
		if row.Count > 0 || row.Quota > 0 || row.TokenUsed > 0 {
			filtered = append(filtered, row)
		}
	}
	return filtered
}

func subtractTokenBreakdownChannelTests(rows []ModelTokenHour, logs []Log) []ModelTokenHour {
	if len(rows) == 0 || len(logs) == 0 {
		return rows
	}
	tests := aggregateChannelTestLogs(logs, func(log *Log) usageAggregationKey {
		return usageAggregationKey{hour: channelTestHour(log.CreatedAt), model: log.ModelName}
	})
	filtered := rows[:0]
	for _, row := range rows {
		test := tests[usageAggregationKey{hour: row.CreatedAt, model: row.ModelName}]
		row.PromptTokens = max(0, row.PromptTokens-test.prompt)
		row.CompletionTokens = max(0, row.CompletionTokens-test.completion)
		if row.PromptTokens > 0 || row.CompletionTokens > 0 {
			filtered = append(filtered, row)
		}
	}
	return filtered
}
