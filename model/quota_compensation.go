/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/
package model

import (
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"
)

type QuotaCompensationRun struct {
	BatchID     string `gorm:"primaryKey;type:varchar(64)"`
	OperatorID  int
	CreatedAt   int64
	CompletedAt int64
	Status      string `gorm:"type:varchar(16)"`
	Granted     int
	Failed      int
}

var ErrQuotaCompensationTooManyUsers = errors.New("quota compensation candidate limit exceeded")

type QuotaCompensationCandidate struct {
	UserID   int    `json:"user_id"`
	Username string `json:"username"`
	Group    string `json:"group"`
	Used     int64  `json:"used"`
}

// GetQuotaCompensationCandidates selects manageable active users with consume logs
// in the requested window. It intentionally caps the result before loading users.
func GetQuotaCompensationCandidates(start, end int64, groups []string, limit, operatorRole int) ([]QuotaCompensationCandidate, error) {
	if operatorRole < common.RoleAdminUser {
		return nil, ErrUserQuotaPermission
	}
	if start <= 0 || end <= start || end-start > int64((90*24*time.Hour).Seconds()) || limit <= 0 {
		return nil, errors.New("invalid quota compensation window")
	}
	type usageRow struct {
		UserID   int   `gorm:"column:user_id"`
		Consumed int64 `gorm:"column:consumed"`
	}
	var usage []usageRow
	query := LOG_DB.Model(&Log{}).
		Select("user_id, SUM(quota) AS consumed").
		Where("type = ? AND created_at >= ? AND created_at < ? AND user_id > 0", LogTypeConsume, start, end).
		Group("user_id").
		Having("SUM(quota) > 0").
		Limit(limit*20 + 1)
	if err := query.Scan(&usage).Error; err != nil {
		return nil, err
	}
	if len(usage) > limit*20 {
		return nil, ErrQuotaCompensationTooManyUsers
	}
	if len(usage) == 0 {
		return []QuotaCompensationCandidate{}, nil
	}
	ids := make([]int, 0, len(usage))
	usageByUser := make(map[int]int64, len(usage))
	for _, row := range usage {
		if row.Consumed > int64(common.MaxWalletQuota) {
			row.Consumed = int64(common.MaxWalletQuota)
		}
		ids = append(ids, row.UserID)
		usageByUser[row.UserID] = row.Consumed
	}
	candidates := make([]QuotaCompensationCandidate, 0, limit)
	for start := 0; start < len(ids); start += 500 {
		end := min(start+500, len(ids))
		var users []User
		userQuery := DB.Where("id IN ? AND status = ?", ids[start:end], common.UserStatusEnabled)
		if operatorRole != common.RoleRootUser {
			userQuery = userQuery.Where("role < ?", operatorRole)
		}
		if len(groups) > 0 {
			userQuery = userQuery.Where(commonGroupCol+" IN ?", groups)
		}
		if err := userQuery.Select("id, username, " + commonGroupCol).Find(&users).Error; err != nil {
			return nil, err
		}
		for _, user := range users {
			candidates = append(candidates, QuotaCompensationCandidate{
				UserID: user.Id, Username: user.Username, Group: user.Group, Used: usageByUser[user.Id],
			})
			if len(candidates) > limit {
				return nil, ErrQuotaCompensationTooManyUsers
			}
		}
	}
	return candidates, nil
}
