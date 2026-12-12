package model

type ChannelChanshuiClock struct {
	ID            int `gorm:"primaryKey;autoIncrement:false"`
	NextStart     int64
	Enabled       bool
	IntervalHours int
}
type ChannelChanshuiConfig struct {
	RetryAt         int64
	LastScheduledAt int64
	Enabled         bool `gorm:"index"`
	IntervalHours   int
	NextDue         int64  `gorm:"index"`
	ChannelID       int    `gorm:"primaryKey;autoIncrement:false"`
	Model           string `gorm:"size:256"`
	Policy          string `gorm:"type:text"`
}

// ChannelChanshuiAudit stores only the fields needed to resume polling and show
// the decision. The nullable unique slot permits one live audit per channel.
type ChannelChanshuiAudit struct {
	ID            int    `gorm:"primaryKey" json:"id"`
	ChannelID     int    `gorm:"index" json:"channel_id"`
	ActiveChannel *int   `gorm:"uniqueIndex" json:"-"`
	RequestID     string `gorm:"size:36;uniqueIndex" json:"-"`
	Model         string `gorm:"size:256" json:"model"`
	DetectedModel string `gorm:"size:256" json:"detected_model,omitempty"`
	Reason        string `gorm:"size:256" json:"reason,omitempty"`
	Policy        string `gorm:"type:text" json:"-"`
	Status        string `gorm:"size:20;index" json:"status"`
	RemoteID      string `gorm:"size:128" json:"-"`
	CreatedAt     int64  `json:"created_at"`
	ExpiresAt     int64  `json:"-"`
	NextPoll      int64  `gorm:"index" json:"-"`
}
