// Security auditing adapted to New API from Wei-Shaw/sub2api (LGPL-3.0).
// See docs/sub2api-security-audit.md for source revision and migration details.
package securityaudit

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var Modules = []string{setting.RiskControlModule, setting.PromptAuditModule}
var Default *Manager

type storedConfig struct {
	Config  setting.SecurityAuditConfig `json:"config"`
	Secrets map[string]string           `json:"secrets"`
}

type NodeStats struct {
	ID         string `json:"id"`
	Active     int64  `json:"active"`
	Total      int64  `json:"total"`
	Failed     int64  `json:"failed"`
	LatencyMS  int64  `json:"latency_ms"`
	AverageMS  int64  `json:"average_ms"`
	HTTPStatus int    `json:"http_status"`
	ErrorCode  string `json:"error_code"`
	TotalMS    int64  `json:"-"`
}

type Counters struct {
	SyncActive  atomic.Int64
	SyncChecked atomic.Int64
	SyncErrors  atomic.Int64
	SyncMS      atomic.Int64

	Active    atomic.Int64
	Enqueued  atomic.Int64
	Dropped   atomic.Int64
	Processed atomic.Int64
	Errors    atomic.Int64
	Blocked   atomic.Int64
	Allowed   atomic.Int64
	Failovers atomic.Int64
}

type Manager struct {
	nodes       map[string]*NodeStats
	key         []byte
	mu          sync.RWMutex
	configs     map[string]setting.SecurityAuditConfig
	counters    map[string]*Counters
	semaphore   chan struct{}
	cancel      context.CancelFunc
	wg          sync.WaitGroup
	instance    string
	lastError   string
	lastCleanup int64
	sendEmail   func(string, string, string) error
}

func NewManager(key []byte) *Manager {
	m := &Manager{nodes: map[string]*NodeStats{}, key: slices.Clone(key), configs: map[string]setting.SecurityAuditConfig{}, counters: map[string]*Counters{}, semaphore: make(chan struct{}, 64), instance: common.GetUUID()}
	for _, module := range Modules {
		m.counters[module] = &Counters{}
	}
	m.sendEmail = common.SendEmail
	return m
}

// A separate persisted key avoids tying audit node credentials to the randomly
// generated dashboard session secret. Existing ciphertext requires this key.
func Initialize() error {
	var key []byte
	var err error
	if value := strings.TrimSpace(os.Getenv("SECURITY_AUDIT_KEY")); value != "" {
		key, err = hex.DecodeString(value)
		if err != nil || len(key) != 32 {
			return errors.New("SECURITY_AUDIT_KEY must contain 64 hexadecimal characters")
		}
	} else {
		path := common.GetEnvOrDefaultString("SECURITY_AUDIT_KEY_FILE", "security-audit.key")
		data, readErr := os.ReadFile(path)
		if errors.Is(readErr, os.ErrNotExist) {
			key = make([]byte, 32)
			if _, err = rand.Read(key); err != nil {
				return err
			}
			file, createErr := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
			if createErr == nil {
				_, err = file.WriteString(hex.EncodeToString(key))
				closeErr := file.Close()
				if err != nil {
					return err
				}
				if closeErr != nil {
					return closeErr
				}
			} else if errors.Is(createErr, os.ErrExist) {
				data, readErr = os.ReadFile(path)
				if readErr != nil {
					return readErr
				}
				key, err = hex.DecodeString(strings.TrimSpace(string(data)))
			} else {
				return createErr
			}
		} else if readErr != nil {
			return readErr
		} else {
			key, err = hex.DecodeString(strings.TrimSpace(string(data)))
		}
		if err != nil || len(key) != 32 {
			return errors.New("Audit encryption key file is invalid")
		}
	}
	if err = ScrubPersistedAuditData(); err != nil {
		return fmt.Errorf("scrub persisted security audit data: %w", err)
	}
	m := NewManager(key)
	if err = m.Load(); err != nil {
		return err
	}
	Default = m
	m.Start(context.Background())
	return nil
}

func (m *Manager) encrypt(plain string) (string, error) {
	block, err := aes.NewCipher(m.key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err = io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, []byte(plain), []byte("newapi-security-audit-v1"))), nil
}

func (m *Manager) decrypt(encoded string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return "", errors.New("Audit credential cannot be decrypted")
	}
	block, err := aes.NewCipher(m.key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(data) < gcm.NonceSize() {
		return "", errors.New("Audit credential cannot be decrypted")
	}
	plain, err := gcm.Open(nil, data[:gcm.NonceSize()], data[gcm.NonceSize():], []byte("newapi-security-audit-v1"))
	if err != nil {
		return "", errors.New("Audit credential cannot be decrypted")
	}
	return string(plain), nil
}

func (m *Manager) encode(cfg setting.SecurityAuditConfig) (string, error) {
	value := storedConfig{Config: cfg, Secrets: map[string]string{}}
	value.Config.Endpoints = slices.Clone(cfg.Endpoints)
	for i, ep := range cfg.Endpoints {
		if ep.Token != "" {
			ciphertext, err := m.encrypt(ep.Token)
			if err != nil {
				return "", err
			}
			value.Secrets[ep.ID] = ciphertext
		}
		value.Config.Endpoints[i].Token = ""
		value.Config.Endpoints[i].ClearToken = false
	}
	data, err := common.Marshal(value)
	return string(data), err
}

func (m *Manager) decode(value model.SecurityAuditText) (setting.SecurityAuditConfig, error) {
	var stored storedConfig
	if err := common.UnmarshalJsonStr(string(value), &stored); err != nil {
		return stored.Config, err
	}
	for i, ep := range stored.Config.Endpoints {
		if secret := stored.Secrets[ep.ID]; secret != "" {
			plain, err := m.decrypt(secret)
			stored.Config.Endpoints[i].HasToken = true
			if err != nil {
				stored.Config.Endpoints[i].TokenStatus = "invalid"
				continue
			}
			stored.Config.Endpoints[i].Token = plain
			stored.Config.Endpoints[i].TokenStatus = "configured"
		} else {
			stored.Config.Endpoints[i].TokenStatus = "missing"
		}
	}
	return stored.Config, nil
}

func (m *Manager) Load() error {
	for _, module := range Modules {
		cfg := setting.DefaultSecurityAuditConfig(module)
		value, err := m.encode(cfg)
		if err != nil {
			return err
		}
		row := model.SecurityAuditConfig{Module: module, Version: 1, Value: model.SecurityAuditText(value), UpdatedAt: time.Now().Unix()}
		if err = model.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
	}
	return m.Refresh()
}

func (m *Manager) Refresh() error {
	configs := map[string]setting.SecurityAuditConfig{}
	for _, module := range Modules {
		row, err := model.GetSecurityAuditConfig(module)
		if err != nil {
			return err
		}
		cfg, err := m.decode(row.Value)
		if err != nil {
			return errors.New("Audit configuration could not be loaded")
		}
		cfg.Version = row.Version
		if err = setting.ValidateSecurityAuditConfig(module, cfg); err != nil {
			return err
		}
		configs[module] = cfg
	}
	m.mu.Lock()
	m.configs = configs
	m.lastError = ""
	m.mu.Unlock()
	return nil
}

func (m *Manager) Config(module string) setting.SecurityAuditConfig {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.configs[module]
}

func (m *Manager) PublicConfig(module string) setting.SecurityAuditConfig {
	cfg := m.Config(module)
	cfg.Endpoints = slices.Clone(cfg.Endpoints)
	for i := range cfg.Endpoints {
		cfg.Endpoints[i].Token = ""
		cfg.Endpoints[i].TokenCiphertext = ""
	}
	return cfg
}

func (m *Manager) Save(module string, cfg setting.SecurityAuditConfig, actor int) (setting.SecurityAuditConfig, error) {
	if err := setting.ValidateSecurityAuditConfig(module, cfg); err != nil {
		return cfg, err
	}
	row, err := model.GetSecurityAuditConfig(module)
	if err != nil {
		return cfg, err
	}
	if row.Version != cfg.Version {
		return cfg, model.ErrAuditConfigConflict
	}
	old, err := m.decode(row.Value)
	if err != nil {
		return cfg, err
	}
	for i, ep := range cfg.Endpoints {
		if ep.ClearToken {
			cfg.Endpoints[i].Token = ""
			continue
		}
		if ep.Token == "" {
			for _, previous := range old.Endpoints {
				if previous.ID == ep.ID {
					if previous.TokenStatus == "invalid" {
						return cfg, errors.New("Audit credential cannot be decrypted; re-enter the API key")
					}
					cfg.Endpoints[i].Token = previous.Token
				}
			}
		}
	}
	cfg.Version++
	encoded, err := m.encode(cfg)
	if err != nil {
		return cfg, err
	}
	if err = model.SaveSecurityAuditConfig(module, encoded, row.Version, actor); err != nil {
		return cfg, err
	}
	if err = m.Refresh(); err != nil {
		return cfg, err
	}
	return m.PublicConfig(module), nil
}

func (m *Manager) Start(parent context.Context) {
	ctx, cancel := context.WithCancel(parent)
	m.cancel = cancel
	for _, module := range Modules {
		for slot := 0; slot < 32; slot++ {
			m.wg.Add(1)
			go m.worker(ctx, module, slot)
		}
	}
	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		ticker := time.NewTicker(3 * time.Second)
		defer ticker.Stop()
		lastCleanup := time.Time{}
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := m.Refresh(); err != nil {
					m.mu.Lock()
					m.lastError = "Audit configuration reload failed"
					m.mu.Unlock()
				}
				if time.Since(lastCleanup) >= time.Hour {
					m.Cleanup()
					lastCleanup = time.Now()
				}
			}
		}
	}()
}

func (m *Manager) Stop() {
	if m.cancel != nil {
		m.cancel()
		m.wg.Wait()
	}
}

func (m *Manager) worker(ctx context.Context, module string, slot int) {
	defer m.wg.Done()
	ticker := time.NewTicker(750 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			cfg := m.Config(module)
			if slot >= cfg.WorkerCount {
				continue
			}
			job, err := model.ClaimSecurityAuditJob(module, fmt.Sprintf("%s-%d", m.instance, slot))
			if errors.Is(err, gorm.ErrRecordNotFound) {
				continue
			}
			if err != nil {
				m.counters[module].Errors.Add(1)
				continue
			}
			m.ProcessJob(ctx, job)
		}
	}
}

func (m *Manager) ProcessJob(ctx context.Context, job *model.SecurityAuditJob) {
	var snapshot Snapshot
	cfg, err := m.decode(job.Policy)
	if err == nil {
		err = common.UnmarshalJsonStr(string(job.Payload), &snapshot)
	}
	if err != nil {
		_ = model.FinishSecurityAuditJob(job, nil, false)
		m.counters[job.Module].Errors.Add(1)
		return
	}
	scanSnapshot := snapshot
	if job.Module == setting.PromptAuditModule {
		scanSnapshot = snapshot.LatestTurn()
	}
	result, scanErr := m.Evaluate(ctx, job.Module, cfg, scanSnapshot)
	if ctx.Err() != nil {
		return
	}
	retry := scanErr != nil && job.Attempts <= cfg.RetryCount
	var event *model.SecurityAuditEvent
	if !retry {
		event = m.Event(job.Module, cfg, snapshot, result, scanErr)
		if event.Decision == "pass" && !cfg.StorePassEvents {
			event = nil
		}
	}
	if err = model.FinishSecurityAuditJob(job, event, retry); err != nil {
		m.counters[job.Module].Errors.Add(1)
		return
	}
	if !retry {
		m.counters[job.Module].Processed.Add(1)
		if event != nil {
			m.AfterEvent(cfg, event)
		}
	}
}

func (m *Manager) Cleanup() {
	now := time.Now().Unix()
	for _, module := range Modules {
		cfg := m.Config(module)
		if err := model.DB.Where("module = ? AND decision = ? AND created_at < ?", module, "pass", now-int64(cfg.PassRetentionDays)*86400).Delete(&model.SecurityAuditEvent{}).Error; err != nil {
			continue
		}
		if err := model.DB.Where("module = ? AND decision <> ? AND created_at < ?", module, "pass", now-int64(cfg.HitRetentionDays)*86400).Delete(&model.SecurityAuditEvent{}).Error; err != nil {
			continue
		}
	}
	m.mu.Lock()
	m.lastCleanup = now
	m.mu.Unlock()
}

func (m *Manager) Runtime(module string) map[string]any {
	cfg := m.Config(module)
	stats := m.counters[module]
	var queued, processing, events int64
	model.DB.Model(&model.SecurityAuditJob{}).Where("module = ? AND status = ?", module, "queued").Count(&queued)
	model.DB.Model(&model.SecurityAuditJob{}).Where("module = ? AND status = ?", module, "processing").Count(&processing)
	model.DB.Model(&model.SecurityAuditEvent{}).Where("module = ?", module).Count(&events)
	m.mu.RLock()
	lastError, cleanup := m.lastError, m.lastCleanup
	nodes := make([]NodeStats, 0, len(cfg.Endpoints))
	for _, ep := range cfg.Endpoints {
		if stat := m.nodes[module+":"+ep.ID]; stat != nil {
			nodes = append(nodes, *stat)
		} else {
			nodes = append(nodes, NodeStats{ID: ep.ID})
		}
	}
	m.mu.RUnlock()
	return map[string]any{"nodes": nodes, "sync_active": stats.SyncActive.Load(), "sync_checked": stats.SyncChecked.Load(), "sync_errors": stats.SyncErrors.Load(), "sync_allowed": stats.Allowed.Load(), "sync_blocked": stats.Blocked.Load(), "sync_average_ms": stats.SyncMS.Load() / max(1, stats.SyncChecked.Load()), "enabled": cfg.Enabled, "mode": cfg.Mode, "config_version": cfg.Version, "worker_count": cfg.WorkerCount, "active_workers": stats.Active.Load(), "queue_capacity": cfg.QueueCapacity, "queued": queued, "processing": processing, "events": events, "enqueued": stats.Enqueued.Load(), "dropped": stats.Dropped.Load(), "processed": stats.Processed.Load(), "errors": stats.Errors.Load(), "blocked": stats.Blocked.Load(), "allowed": stats.Allowed.Load(), "failovers": stats.Failovers.Load(), "last_error": lastError, "last_cleanup_at": cleanup}
}
