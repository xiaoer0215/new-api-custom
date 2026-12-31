package model

import (
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// The primary link stays in users.aff_code. Additional codes are independent of
// the primary link's reset budget and use a separate namespace.
type AffiliateCampaign struct {
	ID        int    `json:"id"`
	UserID    int    `json:"-" gorm:"index;not null"`
	Code      string `json:"code" gorm:"size:32;uniqueIndex;not null"`
	Name      string `json:"name" gorm:"size:48;not null"`
	Source    string `json:"source" gorm:"size:48;not null"`
	Enabled   bool   `json:"enabled" gorm:"not null"`
	CreatedAt int64  `json:"created_at"`
}

// One registration has at most one attribution. Neither campaign status nor a
// later primary-code reset can change the origin of an existing relationship.
type AffiliateAttribution struct {
	InviteeID  int `gorm:"primaryKey;autoIncrement:false"`
	InviterID  int `gorm:"index;not null"`
	CampaignID int `gorm:"index;not null"`
}

type AffiliateCampaignStats struct {
	AffiliateCampaign
	InviteCount     int64   `json:"invite_count"`
	TopUpQuota      int64   `json:"top_up_quota"`
	TopUpMoney      float64 `json:"top_up_money"`
	CommissionQuota int64   `json:"commission_quota"`
}

type AffiliateCampaignReport struct {
	Items           []AffiliateCampaignStats `json:"items"`
	HistoryQuota    int64                    `json:"history_quota"`
	AdjustmentQuota int64                    `json:"adjustment_quota"`
}

func ResolveAffiliateCode(code string) (int, int, error) {
	code = strings.TrimSpace(code)
	if code == "" {
		return 0, 0, gorm.ErrRecordNotFound
	}
	var user User
	err := DB.Select("id").First(&user, "aff_code = ?", code).Error
	if !errors.Is(err, gorm.ErrRecordNotFound) || !strings.HasPrefix(code, "r_") {
		return user.Id, 0, err
	}
	var campaign AffiliateCampaign
	err = DB.Where("code = ? AND enabled = ?", code, true).First(&campaign).Error
	if err != nil {
		return 0, 0, err
	}
	if err = DB.Select("id").Where("status = ?", common.UserStatusEnabled).First(&user, campaign.UserID).Error; err != nil {
		return 0, 0, err
	}
	return user.Id, campaign.ID, nil
}

func (user *User) createWithAffiliateAttribution(tx *gorm.DB) error {
	if user.SignupCampaignID == 0 {
		return userWriteError(tx.Create(user).Error)
	}
	// Recheck under lock: a code may have been stopped while the invitee
	// was verifying their email or completing OAuth.
	var campaign AffiliateCampaign
	if err := lockForUpdate(tx).Where("user_id = ? AND enabled = ?", user.InviterId, true).
		First(&campaign, user.SignupCampaignID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return common.NewMessage("Invalid invitation code")
		}
		return err
	}
	if err := userWriteError(tx.Create(user).Error); err != nil {
		return err
	}
	return tx.Create(&AffiliateAttribution{InviteeID: user.Id, InviterID: user.InviterId, CampaignID: campaign.ID}).Error
}

func SaveAffiliateCampaign(userID, id int, name, source string, enabled bool) (*AffiliateCampaign, error) {
	name, source = strings.TrimSpace(name), strings.TrimSpace(source)
	if userID <= 0 || id < 0 || name == "" || utf8.RuneCountInString(name) > 48 || utf8.RuneCountInString(source) > 48 {
		return nil, common.NewMessage("Invalid parameters")
	}
	campaign := AffiliateCampaign{UserID: userID, Name: name, Source: source, Enabled: enabled}
	if id == 0 {
		campaign.Code = "r_" + common.GetUUID()[:16]
		var count int64
		if err := DB.Unscoped().Model(&User{}).Where("aff_code = ?", campaign.Code).Count(&count).Error; err != nil {
			return nil, err
		}
		if count > 0 {
			return nil, common.NewMessage("Operation failed")
		}
		return &campaign, DB.Create(&campaign).Error
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("user_id = ?", userID).First(&campaign, id).Error; err != nil {
			return err
		}
		campaign.Name, campaign.Source, campaign.Enabled = name, source, enabled
		return tx.Model(&campaign).Select("name", "source", "enabled").Updates(&campaign).Error
	})
	return &campaign, err
}

func GetAffiliateCampaignReport(userID int) (*AffiliateCampaignReport, error) {
	if userID <= 0 {
		return nil, common.NewMessage("Invalid parameters")
	}
	var report AffiliateCampaignReport
	err := DB.Transaction(func(tx *gorm.DB) error {
		var owner User
		if err := tx.Select("id", "aff_code", "aff_count", "aff_history").First(&owner, userID).Error; err != nil {
			return err
		}
		var campaigns []AffiliateCampaign
		if err := tx.Where("user_id = ?", userID).Order("id DESC").Find(&campaigns).Error; err != nil {
			return err
		}
		count, err := getDistinctAffiliateInviteeCount(tx, userID)
		if err != nil {
			return err
		}
		report.HistoryQuota = int64(owner.AffHistoryQuota)
		report.AdjustmentQuota = report.HistoryQuota
		report.Items = append(report.Items, AffiliateCampaignStats{
			AffiliateCampaign: AffiliateCampaign{Code: owner.AffCode, Enabled: true},
			InviteCount:       max(count, int64(owner.AffCount)),
		})
		positions := make(map[int]int, len(campaigns))
		for _, campaign := range campaigns {
			positions[campaign.ID] = len(report.Items)
			report.Items = append(report.Items, AffiliateCampaignStats{AffiliateCampaign: campaign})
		}
		var invites []struct {
			CampaignID int
			Total      int64
		}
		if err := tx.Model(&AffiliateAttribution{}).Select("campaign_id, COUNT(*) AS total").
			Where("inviter_id = ?", userID).Group("campaign_id").Scan(&invites).Error; err != nil {
			return err
		}
		for _, row := range invites {
			if pos, ok := positions[row.CampaignID]; ok {
				report.Items[pos].InviteCount = row.Total
				report.Items[0].InviteCount = max(0, report.Items[0].InviteCount-row.Total)
			}
		}

		// Match the existing ranking ledger. The left join retains historical
		// payments without a campaign, including those from before this upgrade.
		var totals []struct {
			CampaignID      int
			TopUpQuota      int64
			TopUpMoney      float64
			CommissionQuota int64
		}
		if err := tx.Table("affiliate_commission_records AS r").
			Select("COALESCE(a.campaign_id, 0) AS campaign_id, SUM(r.top_up_quota) AS top_up_quota, SUM(r.top_up_money) AS top_up_money, SUM(r.commission_quota - r.reversed_quota) AS commission_quota").
			Joins("LEFT JOIN affiliate_attributions AS a ON a.inviter_id = r.inviter_id AND a.invitee_id = r.user_id").
			Where("r.inviter_id = ?", userID).Group("a.campaign_id").Scan(&totals).Error; err != nil {
			return err
		}
		for _, row := range totals {
			item := &report.Items[positions[row.CampaignID]]
			item.TopUpQuota += row.TopUpQuota
			item.TopUpMoney += row.TopUpMoney
			item.CommissionQuota += row.CommissionQuota
			report.AdjustmentQuota -= row.CommissionQuota
		}
		return nil
	})
	return &report, err
}
