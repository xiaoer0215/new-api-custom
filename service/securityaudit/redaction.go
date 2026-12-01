package securityaudit

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	auditEmailRE        = regexp.MustCompile(`[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}`)
	auditPhoneRE        = regexp.MustCompile(`(?:\+?86[\s-]?)?1[3-9][0-9]{9}`)
	auditIntlPhoneRE    = regexp.MustCompile(`\+[1-9][0-9 .()\-]{7,20}[0-9]`)
	auditIDCardRE       = regexp.MustCompile(`(?:[0-9]{17}[0-9Xx]|[0-9]{15})`)
	auditSSNRE          = regexp.MustCompile(`\b[0-9]{3}-[0-9]{2}-[0-9]{4}\b`)
	auditPassportRE     = regexp.MustCompile(`\b[A-Z][0-9]{7,8}\b`)
	auditBankRE         = regexp.MustCompile(`\b[0-9]{13,19}\b`)
	auditSpacedBankRE   = regexp.MustCompile(`\b(?:[0-9][ -]?){12,18}[0-9]\b`)
	auditIBANRE         = regexp.MustCompile(`\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b`)
	auditJWTRE          = regexp.MustCompile(`\beyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\b`)
	auditBearerRE       = regexp.MustCompile(`(?i)\bBearer\s+[^\s,;]+`)
	auditCommonKeyRE    = regexp.MustCompile(`\b(?:sk-[A-Za-z0-9_\-]{16,}|gh[opusr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16})\b`)
	auditURLAuthRE      = regexp.MustCompile(`(?i)(https?://)[^/\s:@]+:[^@\s/]+@`)
	auditPEMRE          = regexp.MustCompile(`(?s)-----BEGIN [^-]+-----.*?-----END [^-]+-----`)
	auditIPv4RE         = regexp.MustCompile(`\b(?:25[0-5]|2[0-4][0-9]|1?[0-9]{1,2})(?:\.(?:25[0-5]|2[0-4][0-9]|1?[0-9]{1,2})){3}\b`)
	auditMACRE          = regexp.MustCompile(`(?i)\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b`)
	auditScoresObjectRE = regexp.MustCompile(`"scores"\s*:\s*\{[^{}]*\}`)
	auditDamagedScoreRE = regexp.MustCompile(`("[^"]+"\s*:\s*)(?:[0-9.eE+-]*\*+[0-9.eE+-]*|null[eE][+-]?[0-9]+)`)
	auditRequestIDRE    = regexp.MustCompile(`(?i)\brequest\s+id\s*[:\x{ff1a}]\s*([A-Za-z0-9_-]{16,128})`)
	auditFieldRE        = regexp.MustCompile(`(?i)(["']?(?:password|passwd|passcode|pwd|pin|secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|authorization|cookie|session(?:[_-]?(?:id|token))?|account|login|username|user[_-]?name|phone|mobile|tel|email|e-mail|id[_-]?(?:card|number)|identity[_-]?(?:card|number)|national[_-]?id|passport|driver[_-]?license|bank[_-]?(?:card|account)|credit[_-]?card|address|name|real[_-]?name|full[_-]?name|first[_-]?name|last[_-]?name|birth(?:day|date)|date[_-]?of[_-]?birth|wechat|weixin|qq|social[_-]?(?:id|account)|ip[_-]?address|密码|口令|令牌|密钥|授权|凭证|会话|账号|账户|用户名|手机(?:号)?|电话|邮箱|电子邮件|身份证(?:号)?|证件号|护照(?:号)?|驾驶证(?:号)?|银行卡(?:号)?|信用卡(?:号)?|银行账号|姓名|真实姓名|名字|地址|住址|家庭住址|出生日期|生日|微信(?:号)?|微信账号|QQ(?:号|账号)?|IP(?:地址)?)["']?\s*[:=：]\s*)(["'][^"'\r\n]*["']|[^\s,;}&\r\n]+)`)
	auditLongFieldRE    = regexp.MustCompile(`(?i)((?:\b(?:address|full[_-]?name|real[_-]?name)|姓名|真实姓名|地址|住址|家庭住址)\s*[:=：]\s*)[^\r\n,;}&]+`)
)

const auditRedacted = "********"
const auditRedactionMarkerKey = "SecurityAuditStorageRedactionVersion"
const auditRedactionVersion = "8"

// Use escaped code points: legacy patterns contain incorrectly encoded labels.
var auditChineseFieldFixedRE = regexp.MustCompile(
	`(["']?(?:` + strings.Join([]string{
		"\u5bc6\u7801", "\u53e3\u4ee4", "\u4ee4\u724c", "\u5bc6\u94a5", "\u6388\u6743", "\u51ed\u8bc1",
		"\u8d26\u53f7", "\u8d26\u6237", "\u7528\u6237\u540d", "\u624b\u673a\u53f7", "\u624b\u673a", "\u7535\u8bdd",
		"\u90ae\u7bb1", "\u7535\u5b50\u90ae\u4ef6", "\u8eab\u4efd\u8bc1\u53f7", "\u8eab\u4efd\u8bc1",
		"\u8bc1\u4ef6\u53f7", "\u62a4\u7167\u53f7", "\u62a4\u7167", "\u94f6\u884c\u5361\u53f7",
		"\u94f6\u884c\u5361", "\u94f6\u884c\u8d26\u53f7", "\u4fe1\u7528\u5361", "\u59d3\u540d",
		"\u771f\u5b9e\u59d3\u540d", "\u540d\u5b57", "\u5730\u5740", "\u4f4f\u5740", "\u51fa\u751f\u65e5\u671f",
		"\u5fae\u4fe1\u53f7", "\u5fae\u4fe1", "QQ\u53f7", "QQ",
	}, "|") + `)["']?\s*[:=\x{ff1a}]\s*)(["'][^"'\r\n]*["']|[^\s,;}&\r\n]+)`)

var auditChineseSurnames = "\u8d75\u94b1\u5b59\u674e\u5468\u5434\u90d1\u738b\u51af\u9648\u891a\u536b\u848b\u6c88\u97e9\u6768\u6731\u79e6\u5c24\u8bb8\u4f55\u5415\u65bd\u5f20\u5b54\u66f9\u4e25\u534e\u91d1\u9b4f\u9676\u59dc\u620e\u8c22\u90b9\u55bb\u67cf\u6c34\u7ae0\u4e91\u82cf\u6f58\u845b\u595a\u8303\u5f6d\u90ce\u9c81\u97e6\u660c\u9a6c\u82d7\u51e4\u82b1\u65b9\u4fde\u4efb\u8881\u67f3\u9146\u9c8d\u53f2\u5510\u8d39\u5ec9\u5c91\u859b\u96f7\u8d3a\u502a\u6c64\u6ed5\u6bb7\u7f57\u90dd\u90a2\u89e3\u5e94\u5b97\u4e01\u5ba3\u90b5\u7518\u7a7a\u90b1\u53e4\u6613\u66fe\u5df4\u4f0d\u4f59\u5143\u535c\u987e\u5b5f\u5e73\u9ec4\u548c\u7a46\u8427\u5c39\u59da\u90b5\u6e5b\u6c6a\u7941\u6bdb\u79b9\u72c4\u7c73\u8d1d\u660e\u81e7\u8ba1\u4f0f\u6210\u6234\u8c08\u5b8b\u8305\u5e9e\u718a\u7eaa\u8212\u5c48\u9879\u795d\u8463\u6881\u675c\u960e\u84dd\u95f5\u5e2d\u5b63\u9ebb\u5f3a\u8d3e\u8def\u5a04\u5371\u6c5f\u7ae5\u989c\u90ed\u6885\u76db\u6797\u5201\u949f\u5f90\u90b1\u9a86\u9ad8\u590f\u8521\u7530\u6a0a\u80e1\u51cc\u970d\u865e\u4e07\u652f\u67ef\u660a\u7ba1\u5362\u83ab\u67ec\u623f\u88f4\u7f2a\u89e3\u891a\u6768\u65af\u5bbf\u767d\u6000\u84b2\u90a3\u7d22\u54b8\u7c4d\u8d56\u5353\u853a\u5c60\u8499\u6c60\u4e54\u9634\u90c1\u80e5\u80fd\u82cd\u53cc\u95fb\u8398\u515a\u7fdf\u8c2d\u8d21\u52b3\u9022\u59ec\u7533\u6276\u5835\u5189\u5bb0\u90e6\u96cd\u90a2\u749e\u6851\u6842\u6fee\u725b\u5bff\u901a\u8fb9\u6248\u71d5\u5180\u90cf\u6d66\u5c1a\u519c\u6e29\u522b\u5e84\u664f\u67f4\u77bf\u960e\u5145\u6155\u8fde\u8303\u4e60\u5bb9\u5bb0\u6b66\u5de9\u660e"

var auditAddressMarkers = []string{
	auditRunes(0x7701), auditRunes(0x81ea, 0x6cbb, 0x533a), auditRunes(0x5dde), auditRunes(0x5e02),
	auditRunes(0x533a), auditRunes(0x53bf), auditRunes(0x65d7), auditRunes(0x9547), auditRunes(0x4e61),
	auditRunes(0x6751), auditRunes(0x8857, 0x9053),
}

// RedactAuditText is applied at every persistence boundary. It intentionally
// keeps ordinary prose readable while replacing credentials and common PII.
func RedactAuditText(input string) string {
	if input == "" {
		return input
	}
	value := auditPEMRE.ReplaceAllString(input, auditRedacted)
	value = auditURLAuthRE.ReplaceAllString(value, `${1}`+auditRedacted+`@`)
	value = auditBearerRE.ReplaceAllString(value, "Bearer "+auditRedacted)
	value = auditJWTRE.ReplaceAllString(value, auditRedacted)
	value = auditCommonKeyRE.ReplaceAllString(value, auditRedacted)
	value = auditLongFieldRE.ReplaceAllString(value, `${1}`+auditRedacted)
	for _, fieldRE := range []*regexp.Regexp{auditFieldRE, auditChineseFieldFixedRE} {
		value = fieldRE.ReplaceAllStringFunc(value, func(match string) string {
			parts := fieldRE.FindStringSubmatch(match)
			if len(parts) != 3 {
				return auditRedacted
			}
			quote := ""
			if len(parts[2]) >= 2 && (parts[2][0] == 34 || parts[2][0] == 39) {
				quote = string(parts[2][0])
			}
			if quote != "" {
				return parts[1] + quote + auditRedacted + quote
			}
			return parts[1] + auditRedacted
		})
	}
	value = auditEmailRE.ReplaceAllString(value, auditRedacted)
	value = auditPhoneRE.ReplaceAllString(value, auditRedacted)
	value = auditIntlPhoneRE.ReplaceAllString(value, auditRedacted)
	value = auditIDCardRE.ReplaceAllString(value, auditRedacted)
	value = auditSSNRE.ReplaceAllString(value, auditRedacted)
	value = auditPassportRE.ReplaceAllString(value, auditRedacted)
	value = auditSpacedBankRE.ReplaceAllString(value, auditRedacted)
	value = auditBankRE.ReplaceAllString(value, auditRedacted)
	value = auditIBANRE.ReplaceAllString(value, auditRedacted)
	value = auditIPv4RE.ReplaceAllString(value, auditRedacted)
	value = auditMACRE.ReplaceAllString(value, auditRedacted)
	return value
}

func (s Snapshot) RedactedForStorage() Snapshot {
	copy := s
	copy.Images = nil
	if len(s.Segments) > 0 {
		copy.Segments = make([]Segment, len(s.Segments))
		var lines []string
		for i, segment := range s.Segments {
			copy.Segments[i] = segment
			copy.Segments[i].Text = RedactAuditContent(segment.Text)
			if strings.TrimSpace(copy.Segments[i].Text) != "" {
				lines = append(lines, segment.Role+": "+copy.Segments[i].Text)
			}
		}
		copy.Text = strings.Join(lines, "\n\n")
	} else {
		copy.Text = RedactAuditContent(s.Text)
	}
	copy.Length = len([]rune(copy.Text))
	copy.Full = truncateAuditText(copy.Text, copy.Length)
	digest := sha256.Sum256([]byte(copy.Text))
	copy.Hash = hex.EncodeToString(digest[:])
	return copy
}

func RedactAuditContent(input string) string {
	var requestIDs []string
	protected := auditRequestIDRE.ReplaceAllStringFunc(input, func(match string) string {
		parts := auditRequestIDRE.FindStringSubmatchIndex(match)
		requestIDs = append(requestIDs, match[parts[2]:parts[3]])
		return match[:parts[2]] + "\ue000" + strconv.Itoa(len(requestIDs)-1) + "\ue001"
	})
	value := RedactAuditText(protected)
	for i, id := range requestIDs {
		value = strings.ReplaceAll(value, "\ue000"+strconv.Itoa(i)+"\ue001", id)
	}
	lines := strings.Split(value, "\n")
	for i, line := range lines {
		ending := ""
		if strings.HasSuffix(line, "\r") {
			line = strings.TrimSuffix(line, "\r")
			ending = "\r"
		}
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		if isSensitiveAddressLine(trimmed) {
			lines[i] = auditRedacted + ending
			continue
		}
		if redactChineseName(trimmed) {
			lines[i] = auditRedacted + ending
		}
	}
	return strings.Join(lines, "\n")
}

func isSensitiveAddressLine(line string) bool {
	for _, marker := range []string{
		"address", "postal code", "postcode", "zip code", auditRunes(0x5730, 0x5740), auditRunes(0x4f4f, 0x5740),
		auditRunes(0x90ae, 0x7f16), auditRunes(0x90ae, 0x653f, 0x7f16, 0x7801), auditRunes(0x95e8, 0x724c), auditRunes(0x6751, 0x7ec4),
	} {
		if strings.Contains(strings.ToLower(line), marker) {
			return true
		}
	}
	count := 0
	for _, marker := range auditAddressMarkers {
		count += strings.Count(line, marker)
		if count >= 3 {
			return true
		}
	}
	return false
}

func redactChineseName(line string) bool {
	if strings.HasPrefix(strings.ToLower(line), "user:") {
		line = strings.TrimSpace(line[len("user:"):])
	}
	if strings.HasPrefix(line, auditRunes(0x6211, 0x53eb)) {
		line = strings.TrimSpace(line[len(auditRunes(0x6211, 0x53eb)):])
		line = strings.TrimRight(line, " ,，.。:：")
	}
	runes := []rune(line)
	if len(runes) < 2 || len(runes) > 3 || !strings.ContainsRune(auditChineseSurnames, runes[0]) {
		return false
	}
	for _, char := range runes {
		if !unicode.Is(unicode.Han, char) {
			return false
		}
	}
	return true
}

func auditRunes(values ...rune) string { return string(values) }

func truncateAuditText(value string, length int) string {
	const maxAuditRunes = 65536
	runes := []rune(value)
	if length <= maxAuditRunes {
		return value
	}
	return string(runes[:maxAuditRunes]) + "\n[Audit storage truncated after 65536 characters]"
}

func redactedResult(result Result) Result {
	result.MatchedKeyword = RedactAuditText(result.MatchedKeyword)
	return result
}

func redactStoredAuditResult(input string) string {
	var result map[string]any
	if common.UnmarshalJsonStr(input, &result) != nil {
		// Earlier text-based scrubbing damaged numeric scores in otherwise valid results.
		input = auditScoresObjectRE.ReplaceAllStringFunc(input, func(scores string) string {
			return auditDamagedScoreRE.ReplaceAllString(scores, `${1}null`)
		})
		if common.UnmarshalJsonStr(input, &result) != nil {
			return RedactAuditText(input)
		}
	}
	for key, value := range result {
		if str, ok := value.(string); ok {
			result[key] = RedactAuditContent(str)
		}
	}
	encoded, err := common.Marshal(result)
	if err != nil {
		return RedactAuditText(input)
	}
	return string(encoded)
}

func validTelegramGroupURL(raw string) string {
	value := strings.TrimSpace(raw)
	if !strings.HasPrefix(strings.ToLower(value), "https://") {
		return ""
	}
	lower := strings.ToLower(value)
	if strings.HasPrefix(lower, "https://t.me/") || strings.HasPrefix(lower, "https://telegram.me/") {
		return value
	}
	return ""
}

// ScrubPersistedAuditData removes sensitive content written by versions that
// predate storage-boundary redaction. It is idempotent and runs before workers.
func ScrubPersistedAuditData() error {
	var marker model.Option
	// `key` is a reserved word in MySQL. Passing the model condition through
	// GORM keeps the identifier quoted for MySQL, PostgreSQL, and SQLite.
	markerErr := model.DB.Where(&model.Option{Key: auditRedactionMarkerKey}).First(&marker).Error
	if markerErr == nil && marker.Value == auditRedactionVersion {
		return nil
	}
	if markerErr != nil && !errors.Is(markerErr, gorm.ErrRecordNotFound) {
		return markerErr
	}

	const batchSize = 200
	var lastEventID int64
	for {
		var events []model.SecurityAuditEvent
		if err := model.DB.Where("id > ?", lastEventID).Order("id ASC").Limit(batchSize).Find(&events).Error; err != nil {
			return err
		}
		if len(events) == 0 {
			break
		}
		for i := range events {
			event := &events[i]
			updates := map[string]any{
				"prompt_hash": "",
				"prompt_full": RedactAuditContent(string(event.PromptFull)),
				"result":      redactStoredAuditResult(string(event.Result)),
			}
			if err := model.DB.Model(&model.SecurityAuditEvent{}).Where("id = ?", event.ID).Updates(updates).Error; err != nil {
				return err
			}
			lastEventID = event.ID
		}
	}

	var lastJobID int64
	for {
		var jobs []model.SecurityAuditJob
		if err := model.DB.Where("id > ?", lastJobID).Order("id ASC").Limit(batchSize).Find(&jobs).Error; err != nil {
			return err
		}
		if len(jobs) == 0 {
			break
		}
		for i := range jobs {
			job := &jobs[i]
			payload := RedactAuditText(string(job.Payload))
			var snapshot Snapshot
			if common.UnmarshalJsonStr(string(job.Payload), &snapshot) == nil {
				if encoded, err := common.Marshal(snapshot.RedactedForStorage()); err == nil {
					payload = string(encoded)
				}
			}
			if err := model.DB.Model(&model.SecurityAuditJob{}).Where("id = ?", job.ID).Update("payload", payload).Error; err != nil {
				return err
			}
			lastJobID = job.ID
		}
	}
	if model.DB.Dialector.Name() == "sqlite" {
		if err := model.DB.Exec("PRAGMA wal_checkpoint(TRUNCATE)").Error; err != nil {
			return err
		}
		if err := model.DB.Exec("VACUUM").Error; err != nil {
			return err
		}
		if err := model.DB.Exec("PRAGMA wal_checkpoint(TRUNCATE)").Error; err != nil {
			return err
		}
	}
	marker = model.Option{Key: auditRedactionMarkerKey, Value: auditRedactionVersion}
	if err := model.DB.Clauses(clause.OnConflict{UpdateAll: true}).Create(&marker).Error; err != nil {
		return err
	}
	return nil
}
