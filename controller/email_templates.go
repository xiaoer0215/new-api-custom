package controller

import (
	"html/template"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/securityaudit"
	"github.com/gin-gonic/gin"
)

func GetEmailTemplates(c *gin.Context) {
	snapshot, err := common.GetEmailTemplateSnapshot()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, snapshot)
}

func UpdateEmailTemplates(c *gin.Context) {
	var config common.EmailTemplateConfig
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 4<<20), &config); err != nil || config.Templates == nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.SaveEmailTemplates(config); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "email_template.update", map[string]any{"template_count": len(config.Templates)})
	GetEmailTemplates(c)
}

func GetEmailLanguagePolicy(c *gin.Context) {
	policy, err := common.GetEmailLanguagePolicy()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, policy)
}

func UpdateEmailLanguagePolicy(c *gin.Context) {
	var policy common.EmailLanguagePolicy
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 8<<10), &policy); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.SaveEmailLanguagePolicy(policy); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "email_language_policy.update", map[string]any{
		"simplified_chinese":  policy.SimplifiedChinese,
		"traditional_chinese": policy.TraditionalChinese,
		"english_and_other":   policy.EnglishAndOther,
	})
	GetEmailLanguagePolicy(c)
}

type emailTemplateDraftRequest struct {
	Event    string `json:"event"`
	Language string `json:"language"`
	Subject  string `json:"subject"`
	HTML     string `json:"html"`
}

func renderEmailTemplateDraft(request emailTemplateDraftRequest, baseURL string) (string, string, error) {
	item := common.EmailTemplate{
		Event: request.Event, Language: common.NormalizeEmailTemplateLanguage(request.Language),
		Subject: request.Subject, HTML: request.HTML,
	}
	values := common.SampleEmailTemplateValues(item.Event, item.Language)
	if item.Event == common.EmailTemplateSecurityAudit {
		title, content := securityaudit.SampleEmailContent(item.Language)
		values["Title"], values["Content"] = title, template.HTML(content)
	} else {
		values["SystemName"] = common.SystemName
		values["LogoURL"] = service.ResolveEmailLogoURL(common.Logo, baseURL)
		if item.Event == common.EmailTemplateTicketUpdate {
			values["Title"] = ticketEmailTitle(item.Language, common.SystemName, "T-1042")
		}
	}
	return common.RenderEmailTemplateDraft(item, values)
}

func PreviewEmailTemplate(c *gin.Context) {
	var request emailTemplateDraftRequest
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 80<<10), &request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	subject, content, err := renderEmailTemplateDraft(request, requestEmailOrigin(c))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"subject": subject, "html": content})
}

func TestEmailTemplate(c *gin.Context) {
	var request struct {
		Event    string `json:"event"`
		Language string `json:"language"`
		Subject  string `json:"subject"`
		HTML     string `json:"html"`
		Email    string `json:"email"`
	}
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 80<<10), &request); err != nil || len(request.Email) > 254 || common.Validate.Var(request.Email, "required,email") != nil || strings.ContainsAny(request.Email, ";\r\n") {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	subject, content, err := renderEmailTemplateDraft(emailTemplateDraftRequest{
		Event: request.Event, Language: request.Language, Subject: request.Subject, HTML: request.HTML,
	}, requestEmailOrigin(c))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := common.SendEmail(subject, request.Email, content); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "email_template.test", map[string]any{"event": request.Event, "language": common.NormalizeEmailTemplateLanguage(request.Language)})
	common.ApiSuccess(c, nil)
}
