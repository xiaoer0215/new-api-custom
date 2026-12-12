package model

// Model selection is independent of the channel's primary OAuth credential.
type ExcelGrantSettings struct {
	ChannelID int      `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Models    []string `json:"models" gorm:"serializer:json;type:text"`
}
