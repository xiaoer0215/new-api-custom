package model

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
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
				for id := from; id <= to; id++ {
					addID(id)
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

func GetMailBroadcastTargets(mode string, idsText string, idFrom int, idTo int, recentDays int, skipZeroBalance bool) ([]MailBroadcastTarget, error) {
	var users []User
	query := DB.Model(&User{}).Select("id, username, display_name, email").Where("status = ?", common.UserStatusEnabled)
	if skipZeroBalance {
		query = query.Where("quota > 0")
	}

	switch mode {
	case "ids":
		if strings.TrimSpace(idsText) == "" && idFrom > 0 && idTo <= 0 {
			idsText = strconv.Itoa(idFrom)
		}
		if strings.TrimSpace(idsText) == "" && idTo > 0 && idFrom <= 0 {
			idsText = strconv.Itoa(idTo)
		}
		if strings.TrimSpace(idsText) == "" && idFrom > 0 && idTo > 0 {
			if idTo < idFrom {
				idFrom, idTo = idTo, idFrom
			}
			idsText = fmt.Sprintf("%d-%d", idFrom, idTo)
		}
		ids := parseMailBroadcastIDs(idsText)
		if len(ids) == 0 {
			return []MailBroadcastTarget{}, nil
		}
		query = query.Where("id IN ?", ids)
	case "range":
		if idFrom <= 0 && idTo > 0 {
			idFrom = idTo
		}
		if idTo <= 0 && idFrom > 0 {
			idTo = idFrom
		}
		if idFrom <= 0 || idTo <= 0 {
			return []MailBroadcastTarget{}, nil
		}
		if idTo < idFrom {
			idFrom, idTo = idTo, idFrom
		}
		query = query.Where("id BETWEEN ? AND ?", idFrom, idTo)
	case "recent":
		if recentDays <= 0 {
			recentDays = 30
		}
		since := time.Now().Add(-time.Duration(recentDays) * 24 * time.Hour).Unix()
		type row struct {
			UserId        int   `gorm:"column:user_id"`
			LastConsumeAt int64 `gorm:"column:last_consume_at"`
		}
		var rows []row
		if err := LOG_DB.Table("logs").
			Select("user_id, COALESCE(MAX(created_at), 0) AS last_consume_at").
			Where("created_at >= ? AND type = ? AND user_id > 0", since, LogTypeConsume).
			Group("user_id").
			Scan(&rows).Error; err != nil {
			return nil, err
		}
		if len(rows) == 0 {
			return []MailBroadcastTarget{}, nil
		}
		lastMap := make(map[int]int64, len(rows))
		ids := make([]int, 0, len(rows))
		for _, r := range rows {
			lastMap[r.UserId] = r.LastConsumeAt
			ids = append(ids, r.UserId)
		}
		userQuery := DB.Model(&User{}).Select("id, username, display_name, email").Where("status = ? AND id IN ?", common.UserStatusEnabled, ids)
		if skipZeroBalance {
			userQuery = userQuery.Where("quota > 0")
		}
		if err := userQuery.Find(&users).Error; err != nil {
			return nil, err
		}
		result := make([]MailBroadcastTarget, 0, len(users))
		for _, user := range users {
			result = append(result, MailBroadcastTarget{
				Id:            user.Id,
				Username:      user.Username,
				DisplayName:   user.DisplayName,
				Email:         user.Email,
				LastConsumeAt: lastMap[user.Id],
			})
		}
		sort.SliceStable(result, func(i, j int) bool {
			return result[i].LastConsumeAt > result[j].LastConsumeAt
		})
		return result, nil
	}
	if err := query.Order("id asc").Find(&users).Error; err != nil {
		return nil, err
	}

	result := make([]MailBroadcastTarget, 0, len(users))
	for _, user := range users {
		result = append(result, MailBroadcastTarget{
			Id:          user.Id,
			Username:    user.Username,
			DisplayName: user.DisplayName,
			Email:       user.Email,
		})
	}
	return result, nil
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
