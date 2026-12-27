package model

// OpenAIUsageUnallocatedInterval records a cumulative-cost delta that could
// not be attributed to one local consume log. OpenAI's monthly usage endpoint
// exposes neither request IDs nor a request count, so retaining this interval
// is safer than assigning the amount to an arbitrary call.
type OpenAIUsageUnallocatedInterval struct {
	ID            int      `json:"id" gorm:"primaryKey"`
	ChannelID     int      `json:"channel_id" gorm:"uniqueIndex:idx_openai_unallocated_interval,priority:1;index"`
	Period        string   `json:"period" gorm:"size:16;uniqueIndex:idx_openai_unallocated_interval,priority:2"`
	FromSampledAt int64    `json:"from_sampled_at" gorm:"uniqueIndex:idx_openai_unallocated_interval,priority:3"`
	ToSampledAt   int64    `json:"to_sampled_at" gorm:"uniqueIndex:idx_openai_unallocated_interval,priority:4"`
	Amount        *float64 `json:"amount"`
	Reason        string   `json:"reason" gorm:"size:64"`
	LogIDs        string   `json:"log_ids" gorm:"type:text"`
	Calls         int      `json:"calls"`
}
