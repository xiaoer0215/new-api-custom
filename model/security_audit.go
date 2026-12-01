package model

import (
	"errors"
	"github.com/QuantumNous/new-api/common"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// Audit transcripts and queue payloads exceed MySQL TEXT's 64 KiB limit.
type SecurityAuditText string

func (SecurityAuditText) GormDataType() string { return "string" }
func (SecurityAuditText) GormDBDataType(db *gorm.DB, _ *schema.Field) string {
	if db.Dialector.Name() == "mysql" {
		return "LONGTEXT"
	}
	return "TEXT"
}

type SecurityAuditConfig struct {
	Module    string            `json:"module" gorm:"type:varchar(32);primaryKey"`
	Version   int               `json:"version"`
	Value     SecurityAuditText `json:"-"`
	UpdatedAt int64             `json:"updated_at"`
	UpdatedBy int               `json:"updated_by"`
}

type SecurityAuditEvent struct {
	ID             int64             `json:"id" gorm:"primaryKey"`
	Module         string            `json:"module" gorm:"type:varchar(32);index:idx_sec_event_module_time,priority:1"`
	RequestID      string            `json:"request_id" gorm:"type:varchar(128);index"`
	UserID         int               `json:"user_id" gorm:"index"`
	Username       string            `json:"username" gorm:"type:varchar(100)"`
	TokenID        int               `json:"api_key_id" gorm:"index"`
	TokenName      string            `json:"api_key_name" gorm:"type:varchar(100)"`
	GroupName      string            `json:"group" gorm:"type:varchar(200)"`
	Endpoint       string            `json:"endpoint" gorm:"type:varchar(128)"`
	Model          string            `json:"model" gorm:"type:varchar(200)"`
	Mode           string            `json:"mode" gorm:"type:varchar(32)"`
	Decision       string            `json:"decision" gorm:"type:varchar(32);index"`
	RiskLevel      string            `json:"risk_level" gorm:"type:varchar(32)"`
	Action         string            `json:"action" gorm:"type:varchar(32)"`
	PromptHash     string            `json:"prompt_hash" gorm:"type:varchar(64);index"`
	SessionKey     string            `json:"session_key" gorm:"type:varchar(64)"`
	PromptFull     SecurityAuditText `json:"prompt_full,omitempty"`
	Preview        string            `json:"preview" gorm:"type:text"`
	Result         SecurityAuditText `json:"result"`
	ErrorCode      string            `json:"error_code" gorm:"type:varchar(64)"`
	NodeID         string            `json:"node_id" gorm:"type:varchar(64)"`
	ConfigVersion  int               `json:"config_version"`
	LatencyMS      int64             `json:"latency_ms"`
	ViolationCount int               `json:"violation_count"`
	AutoBanned     bool              `json:"auto_banned"`
	EmailSent      bool              `json:"email_sent"`
	CreatedAt      int64             `json:"created_at" gorm:"index:idx_sec_event_module_time,priority:2"`
}

type SecurityAuditJob struct {
	ID          int64             `json:"id" gorm:"primaryKey"`
	Module      string            `json:"module" gorm:"type:varchar(32);index"`
	Payload     SecurityAuditText `json:"-"`
	Policy      SecurityAuditText `json:"-"`
	Status      string            `json:"status" gorm:"type:varchar(32);index"`
	Attempts    int               `json:"attempts"`
	AvailableAt int64             `json:"available_at" gorm:"index"`
	LeaseUntil  int64             `json:"lease_until"`
	LeaseOwner  string            `json:"-" gorm:"type:varchar(64)"`
	CreatedAt   int64             `json:"created_at" gorm:"index"`
}

var ErrAuditConfigConflict = errors.New("Audit configuration changed; reload before saving")
var ErrAuditQueueFull = errors.New("Audit queue is full")

func GetSecurityAuditConfig(module string) (SecurityAuditConfig, error) {
	var cfg SecurityAuditConfig
	err := DB.Where("module = ?", module).First(&cfg).Error
	return cfg, err
}

func SaveSecurityAuditConfig(module, value string, expected, actor int) error {
	result := DB.Model(&SecurityAuditConfig{}).Where("module = ? AND version = ?", module, expected).Updates(map[string]any{"value": value, "version": expected + 1, "updated_at": time.Now().Unix(), "updated_by": actor})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return ErrAuditConfigConflict
	}
	return nil
}

func EnqueueSecurityAudit(job *SecurityAuditJob, capacity int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var config SecurityAuditConfig
		if err := lockForUpdate(tx).Where("module = ?", job.Module).First(&config).Error; err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&SecurityAuditJob{}).Where("module = ?", job.Module).Count(&count).Error; err != nil {
			return err
		}
		if count >= int64(capacity) {
			return ErrAuditQueueFull
		}
		return tx.Create(job).Error
	})
}

func ClaimSecurityAuditJob(module, owner string) (*SecurityAuditJob, error) {
	now := time.Now().Unix()
	var job SecurityAuditJob
	err := DB.Where("module = ? AND ((status = ? AND available_at <= ?) OR (status = ? AND lease_until <= ?))", module, "queued", now, "processing", now).Order("id ASC").First(&job).Error
	if err != nil {
		return nil, err
	}
	result := DB.Model(&SecurityAuditJob{}).Where("id = ? AND ((status = ? AND available_at <= ?) OR (status = ? AND lease_until <= ?))", job.ID, "queued", now, "processing", now).Updates(map[string]any{"status": "processing", "lease_until": now + 300, "lease_owner": owner, "attempts": job.Attempts + 1})
	if result.Error != nil {
		return nil, result.Error
	}
	if result.RowsAffected != 1 {
		return nil, gorm.ErrRecordNotFound
	}
	job.Attempts++
	job.LeaseOwner = owner
	return &job, nil
}

// The lease is checked together with event creation to prevent a stale worker
// from creating a duplicate event after another instance claimed the job.
func FinishSecurityAuditJob(job *SecurityAuditJob, event *SecurityAuditEvent, retry bool) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		query := tx.Where("id = ? AND lease_owner = ? AND status = ?", job.ID, job.LeaseOwner, "processing")
		if retry {
			return query.Model(&SecurityAuditJob{}).Updates(map[string]any{"status": "queued", "lease_owner": "", "lease_until": 0, "available_at": time.Now().Unix() + int64(min(job.Attempts*2, 30))}).Error
		}
		result := query.Delete(&SecurityAuditJob{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 1 && event != nil {
			return tx.Create(event).Error
		}
		return nil
	})
}

func SetSecurityAuditUserStatus(id, status int) error {
	if status != common.UserStatusEnabled && status != common.UserStatusDisabled {
		return errors.New("Invalid user status")
	}
	if err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, id).Error; err != nil {
			return err
		}
		// Protect current role under the same lock as the status mutation.
		if user.Role >= common.RoleAdminUser {
			return errors.New("Administrator accounts cannot be automatically banned")
		}
		if user.Status == status {
			return nil
		}
		if _, err := IncrementUserAuthVersionWithTx(tx, id); err != nil {
			return err
		}
		return tx.Model(&User{}).Where("id = ?", id).Update("status", status).Error
	}); err != nil {
		return err
	}
	cacheErr := PublishUserAuthCache(id)
	_, sessionErr := RevokeAllUserSessions(id, "content_moderation_status_changed")
	tokenErr := InvalidateUserTokensCache(id)
	return errors.Join(cacheErr, sessionErr, tokenErr)
}
