package model

import (
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type MailBroadcastTarget struct {
	Id            int    `json:"id"`
	Username      string `json:"username"`
	DisplayName   string `json:"display_name"`
	Email         string `json:"email"`
	LastConsumeAt int64  `json:"last_consume_at"`
}

type MailBroadcastHistory struct {
	Id        int   `json:"id" gorm:"primaryKey"`
	UserId    int   `json:"user_id" gorm:"uniqueIndex;not null"`
	SentAt    int64 `json:"sent_at" gorm:"bigint;index"`
	UpdatedAt int64 `json:"updated_at" gorm:"bigint"`
	CreatedAt int64 `json:"created_at" gorm:"bigint"`
}

func parseMailBroadcastIDs(raw string) []int {
	parts := strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == ';' || r == '\n' || r == '\r' || r == ' ' || r == '\t' ||
			r == '\uFF0C' || r == '\uFF1B'
	})
	ids := make([]int, 0, len(parts))
	seen := make(map[int]struct{})
	addID := func(id int) {
		if id <= 0 {
			return
		}
		if _, ok := seen[id]; ok {
			return
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		rangeText := strings.NewReplacer(
			"\uFF0D", "-",
			"~", "-",
			"\u2014", "-",
			"\u2013", "-",
		).Replace(part)
		if strings.Count(rangeText, "-") == 1 {
			pair := strings.SplitN(rangeText, "-", 2)
			from, errFrom := strconv.Atoi(strings.TrimSpace(pair[0]))
			to, errTo := strconv.Atoi(strings.TrimSpace(pair[1]))
			if errFrom == nil && errTo == nil && from > 0 && to > 0 {
				if to < from {
					from, to = to, from
				}
				if to-from > 100000 {
					to = from + 100000
				}
				for id := from; ; id++ {
					addID(id)
					if id == to {
						break
					}
				}
				continue
			}
		}
		id, err := strconv.Atoi(part)
		if err == nil {
			addID(id)
		}
	}
	return ids
}

type MailBroadcastAudience struct {
	Mode                     string
	IDsText                  string
	IDFrom, IDTo, RecentDays int
	SkipZeroBalance          bool
}

func GetMailBroadcastTargets(mode string, idsText string, idFrom int, idTo int, recentDays int, skipZeroBalance bool) ([]MailBroadcastTarget, error) {
	audience := MailBroadcastAudience{Mode: mode, IDsText: idsText, IDFrom: idFrom, IDTo: idTo, RecentDays: recentDays, SkipZeroBalance: skipZeroBalance}
	targets, _, err := audience.Targets(1, 0)
	return targets, err
}

func (a MailBroadcastAudience) eligibleUsers() *gorm.DB {
	query := DB.Model(&User{}).Where("status = ?", common.UserStatusEnabled)
	if a.SkipZeroBalance {
		query = query.Where("quota > 0")
	}
	return query
}

// Targets uses a positive page size for the preview. A delivery job requests the
// full audience, without loading authentication or other unrelated user fields.
func (a MailBroadcastAudience) Targets(page, pageSize int) ([]MailBroadcastTarget, int64, error) {
	const fields = "id, username, display_name, email"
	result := []MailBroadcastTarget{}
	if page < 1 {
		page = 1
	}
	from, to := a.IDFrom, a.IDTo
	if from <= 0 {
		from = to
	}
	if to <= 0 {
		to = from
	}
	if to < from {
		from, to = to, from
	}

	var ids []int
	var lastConsume map[int]int64
	switch a.Mode {
	case "all", "", "range":
		query := a.eligibleUsers()
		if a.Mode == "range" {
			if from <= 0 {
				return result, 0, nil
			}
			query = query.Where("id BETWEEN ? AND ?", from, to)
		}
		var total int64
		if pageSize > 0 {
			if err := query.Count(&total).Error; err != nil {
				return nil, 0, err
			}
			if total == 0 || int64(page-1) > (total-1)/int64(pageSize) {
				return result, total, nil
			}
			query = query.Offset((page - 1) * pageSize).Limit(pageSize)
		}
		if err := query.Select(fields).Order("id asc").Find(&result).Error; err != nil {
			return nil, 0, err
		}
		if pageSize <= 0 {
			total = int64(len(result))
		}
		return result, total, nil
	case "ids":
		if strings.TrimSpace(a.IDsText) == "" && from > 0 {
			a.IDsText = fmt.Sprintf("%d-%d", from, to)
		}
		ids = parseMailBroadcastIDs(a.IDsText)
		sort.Ints(ids)
	case "recent":
		if a.RecentDays <= 0 {
			a.RecentDays = 30
		}
		now := time.Now().Unix()
		since := max(int64(0), now-min(int64(a.RecentDays), now/86400+1)*86400)
		var rows []struct {
			UserId        int   `gorm:"column:user_id"`
			LastConsumeAt int64 `gorm:"column:last_consume_at"`
		}
		if err := LOG_DB.Table("logs").
			Select("user_id, COALESCE(MAX(created_at), 0) AS last_consume_at").
			Where("created_at >= ? AND type = ? AND user_id > 0", since, LogTypeConsume).
			Group("user_id").Order("last_consume_at DESC, user_id ASC").
			Scan(&rows).Error; err != nil {
			return nil, 0, err
		}
		lastConsume = make(map[int]int64, len(rows))
		ids = make([]int, 0, len(rows))
		for _, row := range rows {
			lastConsume[row.UserId] = row.LastConsumeAt
			ids = append(ids, row.UserId)
		}
	default:
		return nil, 0, errors.New("invalid recipient selection")
	}

	// Log data can live on a separate database. Match IDs in bounded batches
	// below SQLite's parameter limit, preserving the ordering of the preview.
	var total int64
	for len(ids) > 0 {
		n := min(len(ids), 500)
		batch := ids[:n]
		ids = ids[n:]
		var users []MailBroadcastTarget
		if err := a.eligibleUsers().Select(fields).Where("id IN ?", batch).Find(&users).Error; err != nil {
			return nil, 0, err
		}
		byID := make(map[int]MailBroadcastTarget, len(users))
		for _, user := range users {
			byID[user.Id] = user
		}
		for _, id := range batch {
			user, ok := byID[id]
			if !ok {
				continue
			}
			if pageSize <= 0 || total/int64(pageSize) == int64(page-1) {
				user.LastConsumeAt = lastConsume[id]
				result = append(result, user)
			}
			total++
		}
	}
	return result, total, nil
}

func FormatMailBroadcastTargetLabel(t MailBroadcastTarget) string {
	parts := []string{fmt.Sprintf("#%d", t.Id)}
	if t.Username != "" {
		parts = append(parts, t.Username)
	}
	if t.DisplayName != "" {
		parts = append(parts, t.DisplayName)
	}
	if t.Email != "" {
		parts = append(parts, t.Email)
	}
	return strings.Join(parts, " | ")
}
