package securityaudit

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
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
		m.notifyRiskHit(cfg, event, user.Email)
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

func moderationEmailSubject(cfg setting.SecurityAuditConfig) string {
	siteName := strings.TrimSpace(common.SystemName)
	if siteName == "" {
		siteName = "System"
	}
	return fmt.Sprintf("[%s] Risk Control Alert (%s)", siteName, moderationAuditCode(cfg))
}

func moderationEmailBody(cfg setting.SecurityAuditConfig, event *model.SecurityAuditEvent) string {
	result := Result{}
	if event.Result != "" {
		_ = common.UnmarshalJsonStr(string(event.Result), &result)
	}

	username := event.Username
	if username == "" || username == auditRedacted {
		username = "User"
	}
	siteName := strings.TrimSpace(common.SystemName)
	if siteName == "" {
		siteName = "System"
	}
	riskLevel := auditRiskLevelLabel(event.RiskLevel)
	categories := auditCategoryLabels(result.Categories)
	if len(categories) == 0 {
		categories = []string{"Uncategorized"}
	}
	action := auditActionLabel(event.Action)
	createdAt := "Unknown"
	if event.CreatedAt > 0 {
		createdAt = time.Unix(event.CreatedAt, 0).Format("2006-01-02 15:04:05")
	}

	trigger := "Content safety policy match"
	if result.MatchedKeyword != "" || result.Engine == "keyword" {
		trigger = "Keyword rule match"
	}

	telegramURL := validTelegramGroupURL(common.TelegramGroupURL)
	telegramContact := ""
	if common.TelegramGroupEnabled && telegramURL != "" {
		telegramText := strings.TrimSpace(common.TelegramGroupText)
		if telegramText == "" {
			telegramText = "Contact support on Telegram"
		}
		telegramContact = fmt.Sprintf(`<tr><td style="padding:0 28px 24px;"><div style="padding:15px 16px;border:1px solid #bfdbfe;border-radius:8px;background:#eff6ff;color:#1e3a8a;font-size:13px;line-height:1.7;"><a href="%s" style="color:#0369a1;font-weight:600;text-decoration:none;"><img src="https://telegram.org/img/t_logo.png" alt="Telegram" width="22" height="22" style="display:inline-block;width:22px;height:22px;border:0;vertical-align:middle;margin-right:8px;">%s</a></div></td></tr>`, html.EscapeString(telegramURL), html.EscapeString(telegramText))
	}

	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f3f6fa;color:#1f2937;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your request triggered a content safety policy. See the review details.</div>
<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:#f3f6fa;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%%;max-width:600px;background:#ffffff;border:1px solid #e5eaf0;border-radius:12px;overflow:hidden;box-shadow:0 4px 18px rgba(31,41,55,.06);">
<tr><td style="padding:22px 28px;background:#111827;color:#fff;">
<table role="presentation" width="100%%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:20px;font-weight:700;letter-spacing:.2px;">%s <span style="color:#93c5fd;font-weight:500;">Risk Control Center</span></td>
<td align="right" style="font-size:12px;color:#cbd5e1;">Security Review Notice</td>
</tr></table>
</td></tr>
<tr><td style="padding:30px 28px 8px;">
<p style="margin:0 0 8px;font-size:16px;color:#111827;">Hello, %s:</p>
<p style="margin:0;color:#64748b;font-size:14px;line-height:1.8;">Our system detected that your request triggered a platform safety policy. The review details are below.</p>
</td></tr>
<tr><td style="padding:18px 28px 10px;">
<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="border:1px solid #fecaca;border-radius:8px;background:#fff7f7;">
<tr><td style="padding:16px 18px;">
<div style="font-size:14px;font-weight:700;color:#b91c1c;margin-bottom:5px;">Request Blocked</div>
<div style="font-size:13px;line-height:1.7;color:#7f1d1d;">This request was not forwarded to the upstream model. Contact an administrator with the audit code.</div>
</td><td align="right" style="padding:16px 18px;white-space:nowrap;"><span style="display:inline-block;padding:5px 10px;border-radius:999px;background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:700;">%s</span></td></tr>
</table>
</td></tr>
<tr><td style="padding:10px 28px 22px;">
<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="border:1px solid #e5eaf0;border-radius:8px;border-collapse:separate;overflow:hidden;">
<tr><td colspan="2" style="padding:13px 16px;background:#f8fafc;border-bottom:1px solid #e5eaf0;font-size:13px;font-weight:700;color:#334155;">Review Details</td></tr>
<tr><td style="width:34%%;padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Audit Code</td><td style="padding:11px 16px;color:#111827;font-size:13px;font-weight:600;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Request ID</td><td style="padding:11px 16px;color:#111827;font-size:13px;word-break:break-all;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Review Time</td><td style="padding:11px 16px;color:#111827;font-size:13px;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Risk Level</td><td style="padding:11px 16px;color:#111827;font-size:13px;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Risk Categories</td><td style="padding:11px 16px;color:#111827;font-size:13px;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Trigger Rule</td><td style="padding:11px 16px;color:#111827;font-size:13px;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Action</td><td style="padding:11px 16px;color:#b91c1c;font-size:13px;font-weight:600;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;border-bottom:1px solid #eef2f7;">Model</td><td style="padding:11px 16px;color:#111827;font-size:13px;border-bottom:1px solid #eef2f7;">%s</td></tr>
<tr><td style="padding:11px 16px;color:#64748b;font-size:13px;">Endpoint</td><td style="padding:11px 16px;color:#111827;font-size:13px;word-break:break-all;">%s</td></tr>
</table>
</td></tr>
<tr><td style="padding:0 28px 26px;"><div style="padding:14px 16px;background:#eff6ff;border-left:3px solid #3b82f6;color:#1e40af;font-size:13px;line-height:1.7;">If you believe this was a mistake, contact an administrator and provide the Request ID and Audit Code above.</div></td></tr>
%s
<tr><td style="padding:18px 28px;border-top:1px solid #eef2f7;background:#f8fafc;color:#94a3b8;font-size:12px;line-height:1.7;">This is an automated message. Please do not reply.</td></tr>
</table>
</td></tr></table>
</body></html>`,
		html.EscapeString(siteName),
		html.EscapeString(username),
		html.EscapeString(action),
		html.EscapeString(moderationAuditCode(cfg)),
		html.EscapeString(event.RequestID),
		html.EscapeString(createdAt),
		html.EscapeString(riskLevel),
		html.EscapeString(strings.Join(categories, ", ")),
		html.EscapeString(trigger),
		html.EscapeString(action),
		html.EscapeString(event.Model),
		html.EscapeString(event.Endpoint),
		telegramContact,
	)
}

func auditRiskLevelLabel(level string) string {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "critical", "high":
		return "High"
	case "medium", "moderate":
		return "Medium"
	case "low":
		return "Low"
	case "unknown", "":
		return "Unknown"
	default:
		return level
	}
}

func auditActionLabel(action string) string {
	switch strings.ToLower(strings.TrimSpace(action)) {
	case "block", "blocked", "reject", "rejected":
		return "Blocked"
	case "allow", "allowed", "pass":
		return "Allowed"
	case "error":
		return "Review Error"
	case "":
		return "Blocked"
	default:
		return action
	}
}

func auditCategoryLabels(categories []string) []string {
	labels := map[string]string{
		"keyword":                "Keyword Match",
		"cyber_policy":           "Cyber Policy Match",
		"harassment":             "Harassment",
		"harassment/threatening": "Threatening Harassment",
		"hate":                   "Hate Speech",
		"hate/threatening":       "Threatening Hate Speech",
		"illicit":                "Illicit Content",
		"illicit/violent":        "Illicit Violent Content",
		"self-harm":              "Self-Harm",
		"self-harm/instructions": "Self-Harm Instructions",
		"self-harm/intent":       "Self-Harm Intent",
		"sexual":                 "Sexual Content",
		"sexual/minors":          "Sexual Content Involving Minors",
		"violence":               "Violent Content",
		"violence/graphic":       "Graphic Violence",
	}
	result := make([]string, 0, len(categories))
	for _, category := range categories {
		category = strings.TrimSpace(category)
		if category == "" {
			continue
		}
		if label, ok := labels[strings.ToLower(category)]; ok {
			result = append(result, label)
		} else {
			result = append(result, category)
		}
	}
	return result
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
