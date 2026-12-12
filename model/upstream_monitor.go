package model

import (
	"context"
	"database/sql"
	"net/url"
	"time"

	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Samples keep the original currency. A USD equivalent is not always available
// (for example, some plugins report only quota windows).
type UpstreamBalanceSample struct {
	ChannelID int      `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	SampledAt int64    `json:"sampled_at" gorm:"primaryKey;autoIncrement:false;index"`
	Amount    *float64 `json:"amount"`
	Unit      string   `json:"unit" gorm:"size:32"`
	Rate      *float64 `json:"rate"`
}

type UpstreamMonitorAccount struct {
	ID        int                      `json:"id"`
	Name      string                   `json:"name"`
	Remark    string                   `json:"remark"`
	Kind      string                   `json:"kind"`
	Origin    string                   `json:"origin"`
	Status    string                   `json:"status"`
	ReadAt    int64                    `json:"read_at"`
	Amount    *float64                 `json:"amount"`
	Unit      string                   `json:"unit"`
	Unlimited bool                     `json:"unlimited"`
	Rate      *float64                 `json:"rate"`
	Windows   int                      `json:"windows"`
	Limits    []jsplugin.BalanceWindow `json:"limits,omitempty"`
}

func upstreamMonitorAccounts(tx *gorm.DB, now int64) ([]UpstreamMonitorAccount, error) {
	var channels []Channel
	err := tx.Select("id", "name", "type", "base_url", "remark", "balance", "balance_updated_time", "setting", "channel_info", "other_info").Order("id").Find(&channels).Error
	if err != nil {
		return nil, err
	}
	rows := make([]UpstreamMonitorAccount, 0, len(channels))
	for _, ch := range channels {
		row := UpstreamMonitorAccount{ID: ch.Id, Name: ch.Name, Kind: ch.MonitorBalanceProtocol(), ReadAt: ch.BalanceUpdatedTime, Unit: "USD", Status: "pending"}
		if u, err := url.Parse(ch.GetBaseURL()); err == nil && u.Scheme == "https" && u.User == nil && u.Host != "" {
			row.Origin = "https://" + u.Host
		}
		if ch.Remark != nil {
			row.Remark = *ch.Remark
		}
		detail := ch.GetBalanceDetail()
		if row.Kind == "" && detail == nil && row.ReadAt == 0 {
			row.Status = "unsupported"
		}
		if detail != nil {
			row.Amount, row.Unlimited, row.Windows = detail.Amount, detail.Unlimited, len(detail.Windows)
			row.Limits = detail.Windows
			if detail.Currency != "" {
				row.Unit = detail.Currency
			}
		} else if row.ReadAt > 0 {
			amount := ch.Balance
			row.Amount = &amount
		}
		switch {
		case detail != nil && detail.Error != "":
			row.Status = "failed"
		case row.ReadAt > 0 && now-row.ReadAt > 86400:
			row.Status = "stale"
		case row.ReadAt > 0:
			row.Status = "ok"
		}
		if rate, _, ok := getChannelMonitorStoredUpstreamRatio(&ch, ""); ok {
			row.Rate = &rate
		}
		rows = append(rows, row)
	}
	return rows, nil
}

func GetUpstreamMonitorAccounts(ctx context.Context) ([]UpstreamMonitorAccount, error) {
	return upstreamMonitorAccounts(DB.WithContext(ctx), time.Now().Unix())
}

func GetUpstreamMonitorHistory(ctx context.Context) ([]UpstreamBalanceSample, error) {
	var samples []UpstreamBalanceSample
	err := DB.WithContext(ctx).Where("sampled_at >= ?", time.Now().AddDate(0, 0, -31).Unix()).Order("sampled_at, channel_id").Find(&samples).Error
	return samples, err
}

func SampleUpstreamBalances(ctx context.Context, now time.Time) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		rows, err := upstreamMonitorAccounts(tx, now.Unix())
		if err != nil {
			return err
		}
		samples := make([]UpstreamBalanceSample, 0, len(rows))
		var recent []UpstreamBalanceSample
		const daySeconds = 86400
		dayStart := (now.Unix()+8*3600)/daySeconds*daySeconds - 8*3600
		latest := tx.Model(&UpstreamBalanceSample{}).Select("channel_id, MAX(sampled_at) AS last_at").Where("sampled_at >= ?", dayStart).Group("channel_id")
		if err := tx.Table("upstream_balance_samples AS s").Select("s.*").Joins("JOIN (?) AS latest ON s.channel_id = latest.channel_id AND s.sampled_at = latest.last_at", latest).Scan(&recent).Error; err != nil {
			return err
		}
		previous := make(map[int]UpstreamBalanceSample, len(recent))
		for _, s := range recent {
			previous[s.ChannelID] = s
		}
		value := func(n *float64) sql.NullFloat64 {
			if n == nil {
				return sql.NullFloat64{}
			}
			return sql.NullFloat64{Float64: *n, Valid: true}
		}
		for _, row := range rows {
			amount := row.Amount
			if row.Status == "failed" || row.ReadAt == 0 || row.Unlimited {
				amount = nil
			}
			if amount == nil && row.Rate == nil {
				continue
			}
			if last, ok := previous[row.ID]; ok && last.Unit == row.Unit && value(last.Amount) == value(amount) && value(last.Rate) == value(row.Rate) {
				continue
			}
			samples = append(samples, UpstreamBalanceSample{ChannelID: row.ID, SampledAt: now.Unix(), Amount: amount, Unit: row.Unit, Rate: row.Rate})
		}
		if len(samples) > 0 {
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(&samples, 100).Error; err != nil {
				return err
			}
		}
		return tx.Where("sampled_at < ?", now.AddDate(0, 0, -31).Unix()).Delete(&UpstreamBalanceSample{}).Error
	})
}
