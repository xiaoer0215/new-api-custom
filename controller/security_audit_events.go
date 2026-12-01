package controller

import (
	"crypto/hmac"
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

var auditEventColumns = map[string]string{
	"request_id": "request_id", "user_id": "user_id", "api_key_id": "token_id",
	"group": "group_name", "model": "model", "prompt_hash": "prompt_hash",
	"decision": "decision", "risk_level": "risk_level", "error_code": "error_code",
	"endpoint": "endpoint", "node_id": "node_id", "mode": "mode",
}

func fillAuditUsernames(events []model.SecurityAuditEvent) error {
	ids := make([]int, 0, len(events))
	seen := make(map[int]bool, len(events))
	for _, event := range events {
		if event.UserID > 0 && !seen[event.UserID] {
			ids = append(ids, event.UserID)
			seen[event.UserID] = true
		}
	}
	if len(ids) == 0 {
		return nil
	}
	var users []model.User
	if err := model.DB.Select("id", "username").Where("id IN ?", ids).Find(&users).Error; err != nil {
		return err
	}
	names := make(map[int]string, len(users))
	for _, user := range users {
		names[user.Id] = user.Username
	}
	for i := range events {
		events[i].Username = names[events[i].UserID]
	}
	return nil
}

func auditEventQuery(db *gorm.DB, module string, filters map[string]string) (*gorm.DB, error) {
	query := db.Model(&model.SecurityAuditEvent{}).Where("module = ?", module)
	for key, column := range auditEventColumns {
		if value := strings.TrimSpace(filters[key]); value != "" {
			query = query.Where(column+" = ?", value)
		}
	}
	if search := strings.TrimSpace(filters["search"]); search != "" {
		// Escape literal wildcard characters consistently across SQLite, MySQL and PostgreSQL.
		escaped := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(strings.ToLower(search))
		pattern := "%" + escaped + "%"
		users := db.Model(&model.User{}).Select("id").Where("LOWER(username) LIKE ? ESCAPE '!'", pattern)
		tokens := db.Model(&model.Token{}).Select("id").Where("LOWER(name) LIKE ? ESCAPE '!'", pattern)
		query = query.Where("LOWER(request_id) LIKE ? ESCAPE '!' OR user_id IN (?) OR token_id IN (?)", pattern, users, tokens)
	}
	var start, end int64
	for key, op := range map[string]string{"start_time": ">=", "end_time": "<="} {
		if value := filters[key]; value != "" {
			timestamp, err := strconv.ParseInt(value, 10, 64)
			if err != nil || timestamp < 0 {
				return nil, errors.New("Invalid time filter")
			}
			if key == "start_time" {
				start = timestamp
			} else {
				end = timestamp
			}
			query = query.Where("created_at "+op+" ?", timestamp)
		}
	}
	if end > 0 && start > end {
		return nil, errors.New("Invalid time filter")
	}
	return query, nil
}

type auditDeletePreview struct {
	Module    string            `json:"module"`
	Actor     int               `json:"actor"`
	Filters   map[string]string `json:"filters"`
	MaxID     int64             `json:"max_id"`
	Count     int64             `json:"count"`
	ExpiresAt int64             `json:"expires_at"`
}

func signAuditDeletePreview(preview auditDeletePreview) (string, error) {
	data, err := common.Marshal(preview)
	if err != nil {
		return "", err
	}
	payload := base64.RawURLEncoding.EncodeToString(data)
	return payload + "." + common.GenerateHMAC("security-audit-delete:"+payload), nil
}

func parseAuditDeletePreview(token, module string, actor int) (auditDeletePreview, error) {
	var preview auditDeletePreview
	parts := strings.Split(token, ".")
	if len(parts) != 2 || len(token) > 65536 || !hmac.Equal([]byte(parts[1]), []byte(common.GenerateHMAC("security-audit-delete:"+parts[0]))) {
		return preview, errors.New("Invalid deletion preview")
	}
	data, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil || common.Unmarshal(data, &preview) != nil || preview.Module != module || preview.Actor != actor || preview.ExpiresAt <= time.Now().Unix() || preview.Count <= 0 || preview.MaxID <= 0 {
		return preview, errors.New("Invalid or expired deletion preview")
	}
	return preview, nil
}
