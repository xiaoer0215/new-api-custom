package securityaudit

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

func Eligible(module string, cfg setting.SecurityAuditConfig, s Snapshot) bool {
	if !cfg.Enabled || cfg.Mode == "off" || slices.Contains(cfg.AllowUserIDs, s.UserID) {
		return false
	}
	if !cfg.AllGroups && !slices.Contains(cfg.Groups, s.Group) {
		return false
	}
	selected := slices.Contains(cfg.Models, s.Model)
	if module == setting.PromptAuditModule && len(cfg.ModelGroups) > 0 && !slices.Contains(cfg.ModelGroups, s.Group) {
		return false
	}
	return cfg.ModelFilter == "all" || cfg.ModelFilter == "include" && selected || cfg.ModelFilter == "exclude" && !selected
}

func (m *Manager) Event(module string, cfg setting.SecurityAuditConfig, s Snapshot, result Result, scanErr error) *model.SecurityAuditEvent {
	stored := s.RedactedForStorage()
	event := &model.SecurityAuditEvent{Module: module, RequestID: s.RequestID, UserID: s.UserID, Username: s.Username, TokenID: s.TokenID, TokenName: s.TokenName, GroupName: s.Group, Endpoint: s.Endpoint, Model: s.Model, Mode: cfg.Mode, Decision: result.Decision, RiskLevel: result.RiskLevel, Action: result.Action, PromptHash: m.persistedPromptHash(s), Preview: stored.Preview(), ConfigVersion: cfg.Version, NodeID: result.NodeID, LatencyMS: result.LatencyMS, CreatedAt: time.Now().Unix()}
	event.SessionKey = s.SessionKey
	if module == setting.PromptAuditModule || module == setting.RiskControlModule {
		event.PromptFull = model.SecurityAuditText(stored.Full)
	}
	if scanErr != nil {
		event.Decision, event.RiskLevel, event.Action, event.ErrorCode = "error", "unknown", "Error", "audit_internal_error"
		var failure *ScanError
		if errors.As(scanErr, &failure) {
			event.ErrorCode = failure.Code
			result.HTTPStatus = failure.HTTPStatus
		}
	}
	data, _ := common.Marshal(redactedResult(result))
	event.Result = model.SecurityAuditText(data)
	return event
}

func (m *Manager) persistedPromptHash(s Snapshot) string {
	stored := s.RedactedForStorage()
	mac := hmac.New(sha256.New, m.key)
	_, _ = mac.Write([]byte(stored.Text))
	return hex.EncodeToString(mac.Sum(nil))
}

func (m *Manager) AfterEvent(cfg setting.SecurityAuditConfig, event *model.SecurityAuditEvent) {
	if event.ID == 0 || event.Module != setting.RiskControlModule || event.Decision != "critical" || slices.Contains(cfg.AllowUserIDs, event.UserID) {
		return
	}
	if cfg.ExcludeCyberBanCount && event.ErrorCode == "cyber_policy" {
		return
	}
	var count int64
	query := model.DB.Model(&model.SecurityAuditEvent{}).Where("module = ? AND user_id = ? AND decision = ? AND created_at >= ?", event.Module, event.UserID, "critical", time.Now().Unix()-int64(cfg.ViolationWindowHours)*3600)
	if cfg.ExcludeCyberBanCount {
		query = query.Where("error_code <> ?", "cyber_policy")
	}
	if query.Count(&count).Error != nil {
		return
	}
	event.ViolationCount = int(count)
	user, err := model.GetUserById(event.UserID, false)
	if err != nil {
		return
	}
	isAdmin := user.Role >= common.RoleAdminUser
	if !isAdmin && cfg.AutoBan && count >= int64(cfg.BanThreshold) && user.Status == common.UserStatusEnabled {
		if model.SetSecurityAuditUserStatus(user.Id, common.UserStatusDisabled) == nil {
			event.AutoBanned = true
		}
	}
	if shouldEmailHit(cfg, isAdmin, user.Email) {
		m.notifyRiskHit(cfg, event, user.Email, user.GetSetting().Language)
	}
	model.DB.Model(event).Updates(map[string]any{"violation_count": event.ViolationCount, "auto_banned": event.AutoBanned, "email_sent": event.EmailSent})
}

func shouldEmailHit(cfg setting.SecurityAuditConfig, isAdmin bool, email string) bool {
	if email == "" || isAdmin {
		return false
	}
	return cfg.EmailOnHit
}

func moderationAuditCode(cfg setting.SecurityAuditConfig) string {
	status := cfg.BlockStatus
	if status < 400 || status > 499 {
		status = 403
	}
	return fmt.Sprintf("AUDIT-%d", status)
}

func (m *Manager) record(module string, cfg setting.SecurityAuditConfig, s Snapshot, result Result, err error) error {
	event := m.Event(module, cfg, s, result, err)
	if event.Decision == "pass" && !cfg.StorePassEvents {
		return nil
	}
	if saveErr := model.DB.Create(event).Error; saveErr != nil {
		m.counters[module].Errors.Add(1)
		return saveErr
	}
	m.AfterEvent(cfg, event)
	return nil
}

func (m *Manager) enqueue(module string, cfg setting.SecurityAuditConfig, s Snapshot) {
	// Sampling is stable for a request and only applies to asynchronous observation.
	digest := sha256.Sum256([]byte(s.RequestID + s.Hash))
	if float64(binary.BigEndian.Uint32(digest[:4]))/4294967296 >= cfg.SampleRate {
		return
	}
	storageSnapshot := s.RedactedForStorage()
	payload, err := common.Marshal(storageSnapshot)
	if err != nil {
		m.counters[module].Dropped.Add(1)
		return
	}
	policy, err := m.encode(cfg)
	if err != nil {
		m.counters[module].Dropped.Add(1)
		return
	}
	now := time.Now().Unix()
	job := model.SecurityAuditJob{Module: module, Payload: model.SecurityAuditText(payload), Policy: model.SecurityAuditText(policy), Status: "queued", AvailableAt: now, CreatedAt: now}
	if model.EnqueueSecurityAudit(&job, cfg.QueueCapacity) != nil {
		m.counters[module].Dropped.Add(1)
		return
	}
	m.counters[module].Enqueued.Add(1)
}

func CheckRequest(c *gin.Context) *types.NewAPIError {
	if Default == nil {
		return nil
	}
	active := false
	for _, module := range Modules {
		cfg := Default.Config(module)
		active = active || cfg.Enabled && cfg.Mode != "off"
	}
	if !active {
		return nil
	}
	// Multipart audio/image edits and realtime have their own protocol boundaries.
	if strings.HasPrefix(c.GetHeader("Content-Type"), "multipart/") {
		return nil
	}
	storage, err := common.GetBodyStorage(c)
	if err != nil {
		return auditError("audit_input_unavailable", 503)
	}
	body, err := storage.Bytes()
	if err != nil {
		return auditError("audit_input_unavailable", 503)
	}
	return Default.CheckBody(c, body)
}

func auditError(code string, status int) *types.NewAPIError {
	return types.NewErrorWithStatusCode(errors.New(code), types.ErrorCode(code), status, types.ErrOptionWithSkipRetry())
}

// Cyber rejections are recorded without storing raw prompts or upstream output.
func RecordCyberHit(c *gin.Context) {
	if Default == nil {
		return
	}
	cfg := Default.Config(setting.RiskControlModule)
	storage, err := common.GetBodyStorage(c)
	if err != nil {
		return
	}
	body, err := storage.Bytes()
	if err != nil {
		return
	}
	s := ExtractSnapshot(c, body)
	if !Eligible(setting.RiskControlModule, cfg, s) {
		return
	}
	result := safeResult()
	result.Decision, result.RiskLevel, result.Action, result.Engine = "critical", "high", "Block", "cyber_policy"
	result.Categories = []string{"cyber_policy"}
	event := Default.Event(setting.RiskControlModule, cfg, s, result, nil)
	event.ErrorCode = "cyber_policy"
	if model.DB.Create(event).Error == nil {
		Default.AfterEvent(cfg, event)
	}
}

func (m *Manager) CheckBody(c *gin.Context, body []byte) *types.NewAPIError {
	if !gjson.ValidBytes(body) {
		return auditError("audit_invalid_input", 400)
	}
	snapshot := ExtractSnapshot(c, body)
	if snapshot.Model == "" {
		snapshot.Model = c.GetString("original_model")
	}
	if snapshot.Text == "" && len(snapshot.Images) == 0 {
		return nil
	}
	// Evaluate all synchronous policies before adding any asynchronous jobs.
	for _, module := range Modules {
		cfg := m.Config(module)
		if !Eligible(module, cfg, snapshot) || cfg.Mode == "observe" || cfg.Mode == "async_audit" {
			continue
		}
		m.mu.RLock()
		reloadError := m.lastError
		m.mu.RUnlock()
		if reloadError != "" {
			return auditError("audit_config_unavailable", 503)
		}
		scan := snapshot
		// Prompt audit evaluates only the current turn. The original snapshot is
		// still persisted below so administrators retain the full redacted context.
		if module == setting.PromptAuditModule {
			scan = snapshot.LatestTurn()
		}
		result := Result{}
		cached := false
		if module == setting.RiskControlModule && cfg.PreHashCheck {
			var event model.SecurityAuditEvent
			err := model.DB.Where("module = ? AND prompt_hash = ? AND config_version = ? AND decision = ? AND error_code = ? AND created_at >= ?", module, m.persistedPromptHash(snapshot), cfg.Version, "critical", "", time.Now().Unix()-int64(cfg.HitRetentionDays)*86400).Order("id DESC").First(&event).Error
			if err == nil && common.UnmarshalJsonStr(string(event.Result), &result) == nil {
				cached = true
			}
		}
		var err error
		stats := m.counters[module]
		stats.SyncActive.Add(1)
		started := time.Now()
		if !cached {
			result, err = m.Evaluate(c.Request.Context(), module, cfg, scan)
		}
		stats.SyncActive.Add(-1)
		stats.SyncChecked.Add(1)
		stats.SyncMS.Add(time.Since(started).Milliseconds())
		if err != nil {
			stats.SyncErrors.Add(1)
		}
		saveErr := m.record(module, cfg, snapshot, result, err)
		if err != nil {
			code := "audit_unavailable"
			var failure *ScanError
			if errors.As(err, &failure) {
				code = failure.Code
			}
			status := 503
			if code == "audit_timeout" {
				status = 504
			}
			return auditError(code, status)
		}
		if result.Action == "Block" {
			m.counters[module].Blocked.Add(1)
			code := "content_moderation_blocked"
			status := cfg.BlockStatus
			if module == setting.PromptAuditModule {
				code = "prompt_guard_blocked"
				status = 403
			}
			message := "Request rejected by content moderation"
			if module == setting.RiskControlModule && cfg.BlockMessage != "" {
				message = cfg.BlockMessage
			}
			message = fmt.Sprintf("[AUDIT-%d] %s: %s", status, message, blockReason(result))
			c.Set("security_audit_block", map[string]any{"module": module, "engine": result.Engine, "model": result.Model, "matched_keyword": result.MatchedKeyword, "categories": result.Categories, "scores": result.Scores, "action": result.Action})
			other := model.NewLogOther()
			audit, _ := c.Get("security_audit_block")
			other.SetAdmin("security_audit", audit)
			other.SetPublic("error_code", code)
			other.SetPublic("audit_code", fmt.Sprintf("AUDIT-%d", status))
			other.SetPublic("status_code", status)
			if model.LOG_DB != nil {
				model.RecordErrorLog(c, snapshot.UserID, 0, snapshot.Model, snapshot.TokenName, message, snapshot.TokenID, int(result.LatencyMS/1000), false, snapshot.Group, other)
			}
			response := types.NewErrorWithStatusCode(errors.New(message), types.ErrorCode(code), status, types.ErrOptionWithSkipRetry())
			response.SetClientOverride(status, message)
			return response
		}
		if saveErr != nil && cfg.StorePassEvents {
			return auditError("audit_storage_unavailable", 503)
		}
		m.counters[module].Allowed.Add(1)
	}
	for _, module := range Modules {
		cfg := m.Config(module)
		if Eligible(module, cfg, snapshot) && (cfg.Mode == "observe" || cfg.Mode == "async_audit") {
			m.enqueue(module, cfg, snapshot)
		}
	}
	return nil
}

func blockReason(result Result) string {
	if result.MatchedKeyword != "" {
		return fmt.Sprintf("matched keyword %q", result.MatchedKeyword)
	}
	parts := make([]string, 0, len(result.Categories))
	for _, category := range result.Categories {
		if score, ok := result.Scores[category]; ok {
			parts = append(parts, fmt.Sprintf("%s=%.3f", category, score))
		} else {
			parts = append(parts, category)
		}
	}
	if len(parts) == 0 {
		return "audit decision Block"
	}
	return "risk categories " + strings.Join(parts, ", ")
}
