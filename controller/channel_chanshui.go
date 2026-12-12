package controller

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"golang.org/x/net/idna"
	"gorm.io/gorm"
)

const (
	chanshuiEndpoint            = "https://chanshui.dev/api/v1/audits"
	chanshuiMaxUpstreamURLBytes = 8192
)

var chanshuiID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)
var chanshuiClient = &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

type chanshuiReport struct {
	ID        string         `json:"id"`
	Status    string         `json:"status"`
	PollURL   string         `json:"poll_url"`
	ExpiresAt int64          `json:"expires_at"`
	Verdict   map[string]any `json:"verdict"`
	Probes    []any          `json:"probes"`
}

func (r chanshuiReport) decision(expected string, policy chanshuiPolicy) (string, string, string) {
	if r.Status != "done" && r.Status != "partial" {
		if r.Status == "cancelled" {
			return "unknown", "", "cancelled"
		}
		return "unknown", "", "audit_result_invalid"
	}
	data := map[string]any{"verdict": r.Verdict, "probes": r.Probes}
	d := evaluateChanshuiStopCondition(expected, policy, data)
	candidate, _ := auditObject(r.Verdict["fingerprint"])["top_model"].(string)
	candidate = strings.TrimSpace(candidate)
	if probeIncomplete(data, "fingerprint") {
		candidate = ""
	}
	if policy.StopCondition == nil || (len(policy.StopCondition.Rules) == 1 && policy.StopCondition.Rules[0].Type == "fingerprint_mismatch") {
		switch {
		case d.Status == "passed":
			d.Reason = "fingerprint_match"
		case d.Status == "unknown" && probeIncomplete(data, "fingerprint"):
			d.Reason = "fingerprint_probe_incomplete"
		case d.Status == "unknown":
			d.Reason = "fingerprint_evidence_missing"
		}
	}
	return d.Status, candidate, d.Reason
}

func chanshuiExchange(ctx context.Context, method, target string, body []byte) (chanshuiReport, int, http.Header, error) {
	var report chanshuiReport
	req, err := http.NewRequestWithContext(ctx, method, target, bytes.NewReader(body))
	if err != nil {
		return report, 0, nil, err
	}
	req.Header.Set("Accept", "application/json")
	if method == http.MethodPost {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := chanshuiClient.Do(req)
	if err != nil {
		return report, 0, nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusAccepted {
		return report, resp.StatusCode, resp.Header, nil
	}
	const maxReport = 2 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxReport+1))
	if err != nil || len(data) > maxReport {
		return report, resp.StatusCode, resp.Header, errors.New("invalid audit response")
	}
	err = common.Unmarshal(data, &report)
	return report, resp.StatusCode, resp.Header, err
}

// Chanshui resolves the upstream from its own network. This process only dials
// the audit service, so resolving the upstream here would validate a different
// DNS view than the one used for the actual test.
func validChanshuiUpstream(base string) bool {
	u, err := url.Parse(base)
	if len(base) > chanshuiMaxUpstreamURLBytes || strings.ContainsAny(base, "\r\n\x00\\?#") ||
		err != nil || u.Scheme != "https" || u.Opaque != "" || u.User != nil || u.Hostname() == "" ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return false
	}
	host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
	port := 443
	if u.Port() != "" {
		port, err = strconv.Atoi(u.Port())
		if err != nil {
			return false
		}
	}
	policy := common.SSRFProtection{}
	if policy.ValidateNetworkTarget(host, port) != nil {
		return false
	}
	if net.ParseIP(host) != nil {
		return true
	}
	host, err = idna.Lookup.ToASCII(host)
	if err != nil || strings.ContainsAny(u.Host, "[]%") || len(host) > 253 {
		return false
	}
	labels := strings.Split(host, ".")
	if len(labels) < 2 {
		return false
	}
	for _, label := range labels {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, char := range label {
			if (char < 'a' || char > 'z') && (char < '0' || char > '9') && char != '-' {
				return false
			}
		}
	}
	tld := labels[len(labels)-1]
	if tld[0] < 'a' || tld[0] > 'z' {
		return false
	}
	for _, local := range []string{"localhost", "local", "internal", "home.arpa"} {
		if host == local || strings.HasSuffix(host, "."+local) {
			return false
		}
	}
	return true
}

type chanshuiSubmission struct {
	Model     string         `json:"model"`
	Confirmed bool           `json:"confirmed"`
	RequestID string         `json:"request_id"`
	Policy    chanshuiPolicy `json:"policy"`
}

func StartChanshuiAudit(c *gin.Context) {
	var input chanshuiSubmission
	id, err := strconv.Atoi(c.Param("id"))
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if err != nil || id <= 0 || c.ShouldBindJSON(&input) != nil || !input.Confirmed || uuid.Validate(input.RequestID) != nil || len(input.RequestID) != 36 || input.Model == "" || len(input.Model) > 256 {
		c.AbortWithStatus(400)
		return
	}
	audit, status, message := submitChanshuiAudit(id, input, false)
	if status != 200 {
		if message != "" {
			c.AbortWithStatusJSON(status, gin.H{"success": false, "message": message})
		} else {
			c.AbortWithStatus(status)
		}
		return
	}
	recordManageAudit(c, "channel.chanshui.start", map[string]any{"channel": id, "audit": audit.ID, "model": audit.Model})
	common.ApiSuccess(c, audit)
}

func submitChanshuiAudit(id int, input chanshuiSubmission, scheduled bool) (*model.ChannelChanshuiAudit, int, string) {
	ch, err := model.GetChannelById(id, true)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, 404, ""
	}
	if err != nil {
		return nil, 500, ""
	}
	switch ch.Type {
	case constant.ChannelTypeOpenAI, constant.ChannelTypeAnthropic, constant.ChannelTypeSub2API, constant.ChannelTypeNewAPI:
	default:
		return nil, 400, ""
	}
	key := strings.TrimSpace(ch.Key)
	if ch.ChannelInfo.IsMultiKey || key == "" || strings.ContainsAny(key, "\r\n\t {[") || !slices.Contains(ch.GetModels(), input.Model) {
		return nil, 400, ""
	}
	testModel := input.Model
	if mapping := ch.GetModelMapping(); mapping != "" {
		var aliases map[string]string
		if common.UnmarshalJsonStr(mapping, &aliases) != nil {
			return nil, 400, ""
		}
		if upstream := aliases[testModel]; upstream != "" {
			testModel = upstream
		}
	}
	if len(testModel) > 256 {
		return nil, 400, ""
	}
	base := strings.TrimSpace(ch.GetBaseURL())
	if base == "" {
		base = constant.GetChannelBaseURL(ch.Type)
	}
	if !validChanshuiUpstream(base) {
		return nil, 400, "Chanshui requires a public HTTPS upstream URL without credentials, query parameters or fragments."
	}
	now := time.Now().Unix()
	if err := input.Policy.Normalize(testModel); err != nil {
		return nil, 400, err.Error()
	}
	config, err := common.Marshal(input.Policy)
	if err != nil {
		return nil, 500, ""
	}
	audit := model.ChannelChanshuiAudit{ChannelID: id, ActiveChannel: &id, RequestID: input.RequestID, Model: testModel, Status: "submitting", CreatedAt: now, ExpiresAt: now + 60, NextPoll: now + 60}
	audit.Policy = string(config)
	if err := model.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&audit).Error; err != nil {
			return err
		}
		if scheduled {
			return nil
		}
		return reserveChanshuiStart(tx, time.Now())
	}); err != nil {
		if errors.Is(err, errChanshuiBusy) {
			return nil, 429, "Fingerprint audits must start at least " + strconv.Itoa(int(chanshuiStartInterval/time.Second)) + " seconds apart."
		}
		var existing model.ChannelChanshuiAudit
		if model.DB.Where("channel_id = ? AND request_id = ?", id, input.RequestID).First(&existing).Error == nil {
			return &existing, 200, ""
		}
		if model.DB.Where("active_channel = ?", id).First(&existing).Error == nil {
			return nil, 409, ""
		}
		return nil, 500, ""
	}
	var sections any = input.Policy.Sections
	if len(input.Policy.Sections) == 0 {
		sections = "all"
	}
	payload, err := common.Marshal(gin.H{"base_url": base, "api_key": key, "model": testModel, "protocol": input.Policy.Protocol, "timeout": input.Policy.Timeout, "sections": sections})
	if err != nil {
		return nil, 500, ""
	}
	// Once accepted locally, client disconnects must not lose the remote ID.
	report, code, _, err := chanshuiExchange(context.Background(), http.MethodPost, chanshuiEndpoint, payload)
	updates := map[string]any{"status": "unknown", "active_channel": nil, "reason": "audit_result_invalid"}
	if code != 0 && code != http.StatusAccepted {
		updates["reason"] = "http_" + strconv.Itoa(code)
	}
	if err == nil && code == http.StatusAccepted && chanshuiID.MatchString(report.ID) && report.ExpiresAt > now {
		expected := chanshuiEndpoint + "/" + report.ID
		origin, _ := url.Parse(chanshuiEndpoint)
		poll, parseErr := origin.Parse(report.PollURL)
		if parseErr == nil && poll.String() == expected {
			updates = map[string]any{"status": "running", "remote_id": report.ID, "expires_at": min(report.ExpiresAt, now+86400), "next_poll": now + 10}
		}
	}
	if err := model.DB.Model(&audit).Where("status = ?", "submitting").Updates(updates).Error; err != nil {
		return nil, 500, ""
	}
	if err := model.DB.First(&audit, audit.ID).Error; err != nil {
		return nil, 500, ""
	}
	return &audit, 200, ""
}

func ChanshuiAuditResults(c *gin.Context) {
	raw := strings.Split(c.Query("channels"), ",")
	if len(raw) > 50 {
		c.AbortWithStatus(400)
		return
	}
	ids := make([]int, 0, len(raw))
	for _, item := range raw {
		id, err := strconv.Atoi(item)
		if err != nil || id <= 0 {
			c.AbortWithStatus(400)
			return
		}
		ids = append(ids, id)
	}
	var rows []model.ChannelChanshuiAudit
	latest := model.DB.Model(&model.ChannelChanshuiAudit{}).Select("MAX(id)").Where("channel_id IN ?", ids).Group("channel_id")
	if model.DB.Where("id IN (?)", latest).Find(&rows).Error != nil {
		c.AbortWithStatus(500)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, rows)
}

func StartChanshuiPolling() {
	if !common.IsMasterNode {
		return
	}
	go runChanshuiSchedule()
	go func() {
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			now := time.Now().Unix()
			if model.DB.Model(&model.ChannelChanshuiAudit{}).Where("active_channel IS NOT NULL AND expires_at <= ?", now).Updates(map[string]any{"status": "unknown", "active_channel": nil, "reason": "expired"}).Error != nil {
				common.SysError("chanshui: could not expire pending audits")
				continue
			}
			var due []model.ChannelChanshuiAudit
			if model.DB.Where("status = ? AND next_poll <= ?", "running", now).Order("next_poll, id").Limit(10).Find(&due).Error != nil {
				common.SysError("chanshui: could not read pending audits")
				continue
			}
			for _, row := range due {
				lease := time.Now().Add(time.Minute).Unix()
				claimed := model.DB.Model(&row).Where("status = ? AND next_poll = ?", "running", row.NextPoll).Update("next_poll", lease)
				if claimed.Error != nil || claimed.RowsAffected != 1 {
					continue
				}
				pollChanshuiAudit(row, lease)
			}
		}
	}()
}

func pollChanshuiAudit(row model.ChannelChanshuiAudit, lease int64) {
	outcome := "unknown"
	detectedModel := ""
	reason := "audit_result_invalid"
	nextPoll := lease
	if time.Now().Unix() < row.ExpiresAt && chanshuiID.MatchString(row.RemoteID) {
		report, code, headers, err := chanshuiExchange(context.Background(), http.MethodGet, chanshuiEndpoint+"/"+row.RemoteID, nil)
		switch {
		case code == 429 || code == 503:
			if seconds, e := strconv.Atoi(headers.Get("Retry-After")); e == nil && seconds > 0 {
				nextPoll = time.Now().Unix() + int64(min(seconds, 86400))
			}
			outcome = "running"
		case code == 0 || code >= 500:
			return
		case code == 404 || code == 410:
			reason = "expired"
		case code != 200:
			reason = "http_" + strconv.Itoa(code)
		case err == nil && code == 200 && report.ID == row.RemoteID:
			if report.Status == "queued" || report.Status == "running" {
				return
			}
			var policy chanshuiPolicy
			if row.Policy == "" || common.UnmarshalJsonStr(row.Policy, &policy) == nil {
				outcome, detectedModel, reason = report.decision(row.Model, policy)
			}
		}
	}
	updates := map[string]any{"status": outcome, "next_poll": nextPoll}
	if outcome != "running" {
		updates["reason"] = reason
	}
	if detectedModel != "" {
		updates["detected_model"] = detectedModel
	}
	if outcome != "running" {
		updates["active_channel"] = nil
	}
	if model.DB.Model(&row).Where("status = ? AND next_poll = ?", "running", lease).Updates(updates).Error != nil {
		common.SysError("chanshui: could not save audit result")
	}
}
