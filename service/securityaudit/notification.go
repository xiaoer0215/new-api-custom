package securityaudit

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	htmltemplate "html/template"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
)

func (m *Manager) notifyRiskHit(cfg setting.SecurityAuditConfig, event *model.SecurityAuditEvent, email, language string) {
	var result Result
	if err := common.UnmarshalJsonStr(string(event.Result), &result); err != nil {
		common.SysError(fmt.Sprintf("audit notification result unavailable for event %d", event.ID))
		return
	}
	categories := make([]string, 0, len(result.Categories))
	for _, category := range result.Categories {
		if category = strings.ToLower(strings.TrimSpace(category)); category != "" {
			categories = append(categories, category)
		}
	}
	if len(categories) == 0 {
		categories = []string{strings.ToLower(strings.TrimSpace(result.Engine))}
		if categories[0] == "" {
			categories[0] = "uncategorized"
		}
	}
	slices.Sort(categories)
	categories = slices.Compact(categories)
	session := event.SessionKey
	if session == "" {
		// Jobs queued before this migration have no session identity.
		session = fmt.Sprintf("legacy-request:%s|event:%d", event.RequestID, event.ID)
	}
	ids := make([]string, 0, len(categories))
	for _, category := range categories {
		value, err := common.Marshal([]any{event.Module, event.UserID, session, category})
		if err != nil {
			return
		}
		digest := sha256.Sum256(value)
		ids = append(ids, hex.EncodeToString(digest[:]))
	}
	// Consistent ordering also avoids lock-order inversions across instances.
	slices.Sort(ids)
	owner := common.GetUUID()
	claimed, err := model.ClaimSecurityAuditNotifications(ids, owner)
	if err != nil {
		common.SysError(fmt.Sprintf("audit notification claim failed for event %d: %v", event.ID, err))
		return
	}
	if len(claimed) == 0 {
		return
	}
	if strings.TrimSpace(language) == "" {
		language = common.DefaultLanguage
	}
	title, content := moderationEmailContent(cfg, event, result, language)
	subject, body, renderErr := common.RenderEmailTemplate(common.EmailTemplateSecurityAudit, common.ResolveEmailTemplateLanguage(language), map[string]any{
		"Title":   title,
		"Content": htmltemplate.HTML(content),
	})
	if renderErr != nil {
		err = renderErr
	} else {
		err = m.sendEmail(subject, email, body)
	}
	event.EmailSent = err == nil
	if finishErr := model.FinishSecurityAuditNotifications(claimed, owner, event.ID, event.EmailSent); finishErr != nil {
		common.SysError(fmt.Sprintf("audit notification completion failed for event %d: %v", event.ID, finishErr))
	}
	if err != nil {
		common.SysError(fmt.Sprintf("audit notification delivery failed for event %d: %v", event.ID, err))
	}
}
