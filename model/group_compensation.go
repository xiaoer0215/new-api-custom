package model

import (
	"errors"
	"math"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const GroupCompensationContextKey = "group_compensation_request"
const GroupCompensationRouteContextKey = "group_compensation_route"

var ErrCompensationLimit = errors.New("compensation request limit reached")

// One current entitlement per account/group. Renewing replaces it; rates never stack.
type GroupCompensation struct {
	ID          int     `json:"id"`
	UserID      int     `json:"user_id" gorm:"uniqueIndex:idx_compensation_user_group,priority:1"`
	TargetGroup string  `json:"target_group" gorm:"type:varchar(64);uniqueIndex:idx_compensation_user_group,priority:2"`
	SystemGroup string  `json:"system_group" gorm:"type:varchar(64)"`
	Reason      string  `json:"reason" gorm:"type:varchar(500)"`
	TokenID     int     `json:"token_id" gorm:"index"`
	Ratio       float64 `json:"ratio"`
	ExpiresAt   int64   `json:"expires_at" gorm:"index"`
	RPM         int     `json:"rpm"`
	Concurrency int     `json:"concurrency"`
	BatchID     string  `json:"batch_id" gorm:"type:varchar(64)"`
	CreatedAt   int64   `json:"created_at"`
	EndedAt     int64   `json:"ended_at" gorm:"index"`
	WindowStart int64   `json:"-"`
	WindowCount int     `json:"-"`
}

type GroupCompensationLease struct {
	ID             string `gorm:"primaryKey;type:varchar(64)"`
	CompensationID int    `gorm:"index:idx_compensation_lease,priority:1"`
	ExpiresAt      int64  `gorm:"index:idx_compensation_lease,priority:2"`
}

func GrantGroupCompensation(grant *GroupCompensation, operatorRole int) error {
	if grant.UserID <= 0 || grant.TargetGroup == "" || grant.TargetGroup == "auto" || len(grant.TargetGroup) > 64 ||
		len(grant.SystemGroup) > 64 || len(grant.Reason) > 500 ||
		math.IsNaN(grant.Ratio) || math.IsInf(grant.Ratio, 0) || grant.Ratio <= 0 || grant.Ratio > 10 ||
		grant.ExpiresAt <= common.GetTimestamp() || grant.RPM < 0 || grant.RPM > 100000 || grant.Concurrency < 0 || grant.Concurrency > 1000 {
		return ErrInvalidUserQuotaAdjustment
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, grant.UserID).Error; err != nil {
			return err
		}
		if operatorRole < common.RoleAdminUser || (operatorRole != common.RoleRootUser && operatorRole <= user.Role) {
			return ErrUserQuotaPermission
		}
		if user.Status != common.UserStatusEnabled {
			return ErrInvalidUserQuotaAdjustment
		}
		var existing GroupCompensation
		if err := lockForUpdate(tx).Where("user_id = ? AND target_group = ?", grant.UserID, grant.TargetGroup).First(&existing).Error; err == nil {
			if existing.TokenID > 0 {
				if err := tx.Model(&Token{}).Where("id = ? AND user_id = ?", existing.TokenID, existing.UserID).Update("status", common.TokenStatusDisabled).Error; err != nil {
					return err
				}
			}
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		grant.CreatedAt = common.GetTimestamp()
		grant.EndedAt = 0
		return tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "user_id"}, {Name: "target_group"}},
			DoUpdates: clause.AssignmentColumns([]string{"system_group", "reason", "token_id", "ratio", "expires_at", "rpm", "concurrency", "batch_id", "created_at", "ended_at"}),
		}).Create(grant).Error
	})
	if err == nil {
		common.NotifyConsoleUser(grant.UserID, common.ConsoleCompensation, common.ConsoleKeys)
	}
	return err
}

func ActiveGroupCompensations(userID int) ([]GroupCompensation, error) {
	grants := []GroupCompensation{}
	err := DB.Where("user_id = ? AND expires_at > ?", userID, common.GetTimestamp()).Order("expires_at ASC").Find(&grants).Error
	return grants, err
}

func ActiveGroupCompensationByRoute(userID int, route string) (*GroupCompensation, error) {
	var grant GroupCompensation
	err := DB.Where("user_id = ? AND target_group = ? AND expires_at > ? AND ended_at = 0", userID, route, common.GetTimestamp()).First(&grant).Error
	if err != nil {
		return nil, err
	}
	return &grant, nil
}

func GetGroupCompensation(id int) (*GroupCompensation, error) {
	var grant GroupCompensation
	err := DB.First(&grant, id).Error
	if err != nil {
		return nil, err
	}
	return &grant, nil
}

func ActiveGroupCompensationForSystemGroup(userID int, systemGroup string) ([]GroupCompensation, error) {
	grants := []GroupCompensation{}
	err := DB.Where("user_id = ? AND system_group = ? AND target_group <> system_group AND expires_at > ? AND ended_at = 0", userID, systemGroup, common.GetTimestamp()).Find(&grants).Error
	return grants, err
}

func EndGroupCompensation(id int, now int64) error {
	var token *Token
	var grant GroupCompensation
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&grant, id).Error; err != nil {
			return err
		}
		if grant.EndedAt != 0 || grant.ExpiresAt <= now {
			return gorm.ErrRecordNotFound
		}
		grant.EndedAt, grant.ExpiresAt = now, now
		if grant.TokenID > 0 {
			token = &Token{}
			if err := tx.First(token, "id = ? AND user_id = ?", grant.TokenID, grant.UserID).Error; err != nil {
				if !errors.Is(err, gorm.ErrRecordNotFound) {
					return err
				}
				token = nil
			} else {
				token.Status = common.TokenStatusDisabled
				if err := tx.Model(token).Update("status", token.Status).Error; err != nil {
					return err
				}
			}
		}
		return tx.Model(&grant).Updates(map[string]any{"ended_at": now, "expires_at": now}).Error
	})
	if err == nil {
		common.NotifyConsoleUser(grant.UserID, common.ConsoleCompensation, common.ConsoleKeys)
	}
	if err == nil && token != nil {
		if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
			common.SysError("compensation token cache invalidation: " + cacheErr.Error())
		}
	}
	return err
}

func ClaimGroupCompensationToken(userID, compensationID int, token *Token) error {
	err := DB.Transaction(func(tx *gorm.DB) error {
		var grant GroupCompensation
		if err := lockForUpdate(tx).First(&grant, compensationID).Error; err != nil {
			return err
		}
		if grant.UserID != userID || grant.ExpiresAt <= common.GetTimestamp() || grant.EndedAt != 0 || grant.SystemGroup == "" {
			return ErrInvalidUserQuotaAdjustment
		}
		if grant.TokenID > 0 {
			var current Token
			if err := tx.First(&current, grant.TokenID).Error; err == nil && current.Status == common.TokenStatusEnabled {
				return ErrInvalidUserQuotaAdjustment
			}
		}
		var user User
		if err := tx.First(&user, userID).Error; err != nil {
			return err
		}
		if user.Status != common.UserStatusEnabled || user.AccessRestricted || user.BlockTokenCreate {
			return ErrInvalidUserQuotaAdjustment
		}
		if token.AllowIps != nil || token.ModelLimitsEnabled {
			return ErrInvalidUserQuotaAdjustment
		}
		token.UserId, token.Group, token.ExpiredTime = userID, grant.TargetGroup, grant.ExpiresAt
		token.CreatedTime, token.AccessedTime = common.GetTimestamp(), common.GetTimestamp()
		token.UnlimitedQuota = true
		if token.Name == "" || len(token.Name) > 50 {
			return ErrInvalidUserQuotaAdjustment
		}
		if err := tx.Create(token).Error; err != nil {
			return err
		}
		return tx.Model(&grant).Update("token_id", token.Id).Error
	})
	if err == nil {
		common.NotifyConsoleUser(userID, common.ConsoleCompensation, common.ConsoleKeys)
	}
	return err
}

func EndGroupCompensationsByBatch(batchID string, now int64) ([]GroupCompensation, error) {
	var grants []GroupCompensation
	if err := DB.Where("batch_id = ? AND ended_at = 0 AND expires_at > ?", batchID, now).Find(&grants).Error; err != nil {
		return nil, err
	}
	ended := make([]GroupCompensation, 0, len(grants))
	for _, grant := range grants {
		if err := EndGroupCompensation(grant.ID, now); err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return ended, err
		} else if err == nil {
			ended = append(ended, grant)
		}
	}
	return ended, nil
}

func ListGroupCompensations(batchID string, limit int) ([]GroupCompensation, error) {
	grants := []GroupCompensation{}
	query := DB.Order("id DESC").Limit(limit)
	if batchID != "" {
		query = query.Where("batch_id = ?", batchID)
	}
	err := query.Find(&grants).Error
	return grants, err
}

// Admission is serialized on the entitlement row, across tokens and server nodes.
func acquireGroupCompensation(id int, now int64) (*GroupCompensation, string, error) {
	var grant GroupCompensation
	leaseID := common.GetUUID()
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&grant, id).Error; err != nil {
			return err
		}
		if grant.ExpiresAt <= now {
			return nil
		}
		if grant.WindowStart+60 <= now {
			grant.WindowStart, grant.WindowCount = now, 0
		}
		if grant.RPM > 0 && grant.WindowCount >= grant.RPM {
			return ErrCompensationLimit
		}
		if err := tx.Where("compensation_id = ? AND expires_at <= ?", id, now).Delete(&GroupCompensationLease{}).Error; err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&GroupCompensationLease{}).Where("compensation_id = ?", id).Count(&count).Error; err != nil {
			return err
		}
		if grant.Concurrency > 0 && count >= int64(grant.Concurrency) {
			return ErrCompensationLimit
		}
		grant.WindowCount++
		if err := tx.Model(&grant).Updates(map[string]any{"window_start": grant.WindowStart, "window_count": grant.WindowCount}).Error; err != nil {
			return err
		}
		return tx.Create(&GroupCompensationLease{ID: leaseID, CompensationID: id, ExpiresAt: now + 90}).Error
	})
	if err != nil {
		return nil, "", err
	}
	if grant.ExpiresAt <= now {
		return nil, "", nil
	}
	return &grant, leaseID, nil
}

// A request holds its admitted rate through settlement, including retries and expiry.
type GroupCompensationRequest struct {
	mu       sync.Mutex
	grants   map[string]GroupCompensation
	admitted map[string]GroupCompensation
	leases   []string
	stop     chan struct{}
	done     chan struct{}
}

func NewGroupCompensationRequest(grants []GroupCompensation) *GroupCompensationRequest {
	s := &GroupCompensationRequest{grants: map[string]GroupCompensation{}, admitted: map[string]GroupCompensation{}, stop: make(chan struct{}), done: make(chan struct{})}
	for _, grant := range grants {
		s.grants[grant.TargetGroup] = grant
	}
	go s.heartbeat()
	return s
}

func (s *GroupCompensationRequest) Admit(group string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.admitted[group]; ok {
		return nil
	}
	grant, ok := s.grants[group]
	if !ok {
		return nil
	}
	current, lease, err := acquireGroupCompensation(grant.ID, common.GetTimestamp())
	if err != nil {
		return err
	}
	if current != nil {
		s.admitted[group] = *current
		s.leases = append(s.leases, lease)
	}
	return nil
}

func (s *GroupCompensationRequest) ForGroup(group string) *GroupCompensation {
	s.mu.Lock()
	defer s.mu.Unlock()
	grant, ok := s.admitted[group]
	if !ok {
		return nil
	}
	return &grant
}

func (s *GroupCompensationRequest) heartbeat() {
	defer close(s.done)
	tick := time.NewTicker(30 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-s.stop:
			return
		case <-tick.C:
			s.mu.Lock()
			if len(s.leases) > 0 {
				if err := DB.Model(&GroupCompensationLease{}).Where("id IN ?", s.leases).Update("expires_at", common.GetTimestamp()+90).Error; err != nil {
					common.SysError("compensation lease renewal: " + err.Error())
				}
			}
			s.mu.Unlock()
		}
	}
}

func (s *GroupCompensationRequest) Close() {
	close(s.stop)
	<-s.done
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.leases) > 0 {
		if err := DB.Where("id IN ?", s.leases).Delete(&GroupCompensationLease{}).Error; err != nil {
			common.SysError("compensation lease release: " + err.Error())
		}
	}
}
