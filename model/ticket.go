package model

import (
	"crypto/rand"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

const (
	TicketStatusOpen       = "open"
	TicketStatusPending    = "pending"
	TicketStatusProcessing = "processing"
	TicketStatusReplied    = "replied"
	TicketStatusResolved   = "resolved"
	TicketStatusClosed     = "closed"
	ticketNoLength         = 8
	ticketNoChars          = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	ticketStatusOrderSQL   = "CASE status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 WHEN 'processing' THEN 2 WHEN 'replied' THEN 3 WHEN 'resolved' THEN 4 WHEN 'closed' THEN 5 ELSE 99 END ASC, last_reply_at DESC, id DESC"
)

type Ticket struct {
	Id          int    `json:"id"`
	TicketNo    string `json:"ticket_no" gorm:"column:ticket_no;type:varchar(8);uniqueIndex:idx_tickets_ticket_no"`
	UserId      int    `json:"user_id" gorm:"index"`
	Username    string `json:"username" gorm:"type:varchar(64);index"`
	Title       string `json:"title" gorm:"type:varchar(255);index"`
	Category    string `json:"category" gorm:"type:varchar(64);default:'general';index"`
	Priority    string `json:"priority" gorm:"type:varchar(32);default:'normal';index"`
	Status      string `json:"status" gorm:"type:varchar(32);default:'open';index"`
	UserUnread  bool   `json:"user_unread" gorm:"default:false;index"`
	AdminUnread bool   `json:"admin_unread" gorm:"default:false;index"`
	LastReplyAt int64  `json:"last_reply_at" gorm:"index"`
	CreatedAt   int64  `json:"created_at" gorm:"index"`
	UpdatedAt   int64  `json:"updated_at" gorm:"index"`
	ClosedAt    int64  `json:"closed_at" gorm:"index"`
}

type TicketMessage struct {
	Id         int    `json:"id"`
	TicketId   int    `json:"ticket_id" gorm:"index"`
	SenderId   int    `json:"sender_id" gorm:"index"`
	SenderName string `json:"sender_name" gorm:"type:varchar(64)"`
	SenderRole string `json:"sender_role" gorm:"type:varchar(32);index"`
	Content    string `json:"content" gorm:"type:text"`
	Images     string `json:"images" gorm:"type:text"`
	CreatedAt  int64  `json:"created_at" gorm:"index"`
}

func NormalizeTicketStatus(status string) string {
	status = strings.TrimSpace(strings.ToLower(status))
	switch status {
	case TicketStatusOpen, TicketStatusPending, TicketStatusProcessing, TicketStatusReplied, TicketStatusResolved, TicketStatusClosed:
		return status
	default:
		return TicketStatusOpen
	}
}

func IsValidTicketStatus(status string) bool {
	status = strings.TrimSpace(strings.ToLower(status))
	return status == TicketStatusOpen ||
		status == TicketStatusPending ||
		status == TicketStatusProcessing ||
		status == TicketStatusReplied ||
		status == TicketStatusResolved ||
		status == TicketStatusClosed
}

func NormalizeTicketPriority(priority string) string {
	priority = strings.TrimSpace(strings.ToLower(priority))
	switch priority {
	case "low", "normal", "high", "urgent":
		return priority
	default:
		return "normal"
	}
}

func NormalizeTicketCategory(category string) string {
	category = strings.TrimSpace(strings.ToLower(category))
	if category == "" {
		return "general"
	}
	if len(category) > 64 {
		category = category[:64]
	}
	return category
}

func normalizeTicketNo(ticketNo string) string {
	return strings.ToUpper(strings.TrimSpace(ticketNo))
}

func isValidTicketNo(ticketNo string) bool {
	ticketNo = normalizeTicketNo(ticketNo)
	if len(ticketNo) != ticketNoLength {
		return false
	}
	for _, char := range ticketNo {
		if (char < 'A' || char > 'Z') && (char < '0' || char > '9') {
			return false
		}
	}
	return true
}

func (ticket *Ticket) DisplayNo() string {
	if ticket == nil {
		return ""
	}
	if ticketNo := normalizeTicketNo(ticket.TicketNo); ticketNo != "" {
		return ticketNo
	}
	if ticket.Id > 0 {
		return strconv.Itoa(ticket.Id)
	}
	return ""
}

func generateTicketNoCandidate() (string, error) {
	buf := make([]byte, ticketNoLength)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	for i := range buf {
		buf[i] = ticketNoChars[int(buf[i])%len(ticketNoChars)]
	}
	return string(buf), nil
}

func generateUniqueTicketNo(tx *gorm.DB) (string, error) {
	for attempt := 0; attempt < 32; attempt++ {
		ticketNo, err := generateTicketNoCandidate()
		if err != nil {
			return "", err
		}
		var count int64
		if err := tx.Model(&Ticket{}).Where("ticket_no = ?", ticketNo).Count(&count).Error; err != nil {
			return "", err
		}
		if count == 0 {
			return ticketNo, nil
		}
	}
	return "", fmt.Errorf("failed to generate unique ticket number")
}

func EnsureTicketNumbers() error {
	if !DB.Migrator().HasTable(&Ticket{}) {
		return nil
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var tickets []Ticket
		if err := tx.Model(&Ticket{}).Select("id", "ticket_no").Order("id asc").Find(&tickets).Error; err != nil {
			return err
		}
		seen := make(map[string]struct{}, len(tickets))
		for _, ticket := range tickets {
			ticketNo := normalizeTicketNo(ticket.TicketNo)
			needsNew := !isValidTicketNo(ticketNo)
			if !needsNew {
				if _, exists := seen[ticketNo]; exists {
					needsNew = true
				}
			}
			if needsNew {
				var err error
				ticketNo, err = generateUniqueTicketNo(tx)
				if err != nil {
					return err
				}
			}
			if ticketNo != ticket.TicketNo {
				if err := tx.Model(&Ticket{}).Where("id = ?", ticket.Id).Update("ticket_no", ticketNo).Error; err != nil {
					return err
				}
			}
			seen[ticketNo] = struct{}{}
		}
		return nil
	})
}

func CreateTicket(ticket *Ticket, firstMessage *TicketMessage, extraMessages ...*TicketMessage) error {
	if ticket == nil || firstMessage == nil {
		return errors.New("invalid ticket")
	}
	now := time.Now().Unix()
	if ticket.CreatedAt == 0 {
		ticket.CreatedAt = now
	}
	if ticket.UpdatedAt == 0 {
		ticket.UpdatedAt = now
	}
	if ticket.LastReplyAt == 0 {
		ticket.LastReplyAt = now
	}
	ticket.Status = NormalizeTicketStatus(ticket.Status)
	ticket.Priority = NormalizeTicketPriority(ticket.Priority)
	ticket.Category = NormalizeTicketCategory(ticket.Category)
	ticket.UserUnread = firstMessage.SenderRole == "admin" && firstMessage.SenderId != ticket.UserId
	ticket.AdminUnread = !ticket.UserUnread
	if firstMessage.CreatedAt == 0 {
		firstMessage.CreatedAt = now
	}
	for _, message := range extraMessages {
		if message != nil && message.CreatedAt == 0 {
			message.CreatedAt = now
		}
	}

	return DB.Transaction(func(tx *gorm.DB) error {
		if !isValidTicketNo(ticket.TicketNo) {
			ticketNo, err := generateUniqueTicketNo(tx)
			if err != nil {
				return err
			}
			ticket.TicketNo = ticketNo
		} else {
			ticket.TicketNo = normalizeTicketNo(ticket.TicketNo)
		}
		if err := tx.Create(ticket).Error; err != nil {
			return err
		}
		firstMessage.TicketId = ticket.Id
		if err := tx.Create(firstMessage).Error; err != nil {
			return err
		}
		for _, message := range extraMessages {
			if message == nil {
				continue
			}
			message.TicketId = ticket.Id
			if err := tx.Create(message).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func applyTicketFilters(query *gorm.DB, status string, keyword string) *gorm.DB {
	status = strings.TrimSpace(strings.ToLower(status))
	if status != "" && status != "all" && IsValidTicketStatus(status) {
		query = query.Where("status = ?", status)
	}

	keyword = strings.TrimSpace(keyword)
	if keyword == "" {
		return query
	}

	like := "%" + keyword + "%"
	ticketNoLike := "%" + normalizeTicketNo(keyword) + "%"
	if id, err := strconv.Atoi(keyword); err == nil {
		query = query.Where("(UPPER(COALESCE(ticket_no, '')) LIKE ? OR id = ? OR user_id = ? OR title LIKE ? OR username LIKE ?)", ticketNoLike, id, id, like, like)
	} else {
		query = query.Where("(UPPER(COALESCE(ticket_no, '')) LIKE ? OR title LIKE ? OR username LIKE ?)", ticketNoLike, like, like)
	}
	return query
}

func ListUserTickets(userId int, pageInfo *common.PageInfo, status string, keyword string) ([]*Ticket, int64, error) {
	var tickets []*Ticket
	var total int64
	query := DB.Model(&Ticket{}).Where("user_id = ?", userId)
	query = applyTicketFilters(query, status, keyword)

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := query.Order(ticketStatusOrderSQL).Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&tickets).Error; err != nil {
		return nil, 0, err
	}
	return tickets, total, nil
}

func ListAllTickets(pageInfo *common.PageInfo, status string, keyword string) ([]*Ticket, int64, error) {
	var tickets []*Ticket
	var total int64
	query := DB.Model(&Ticket{})
	query = applyTicketFilters(query, status, keyword)

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := query.Order(ticketStatusOrderSQL).Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&tickets).Error; err != nil {
		return nil, 0, err
	}
	return tickets, total, nil
}

func GetTicketById(id int) (*Ticket, error) {
	if id <= 0 {
		return nil, errors.New("invalid ticket id")
	}
	ticket := &Ticket{}
	err := DB.First(ticket, "id = ?", id).Error
	return ticket, err
}

func GetTicketByRef(ref string) (*Ticket, error) {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return nil, errors.New("invalid ticket ref")
	}
	if id, err := strconv.Atoi(ref); err == nil && id > 0 {
		return GetTicketById(id)
	}
	ticket := &Ticket{}
	err := DB.First(ticket, "ticket_no = ?", normalizeTicketNo(ref)).Error
	return ticket, err
}

func GetTicketMessages(ticketId int) ([]*TicketMessage, error) {
	var messages []*TicketMessage
	err := DB.Where("ticket_id = ?", ticketId).Order("id asc").Find(&messages).Error
	return messages, err
}

func AddTicketMessage(ticketId int, message *TicketMessage, nextStatus string) error {
	if ticketId <= 0 || message == nil {
		return errors.New("invalid ticket message")
	}
	now := time.Now().Unix()
	if message.CreatedAt == 0 {
		message.CreatedAt = now
	}
	message.TicketId = ticketId

	updates := map[string]any{
		"last_reply_at": message.CreatedAt,
		"updated_at":    message.CreatedAt,
	}
	switch strings.TrimSpace(strings.ToLower(message.SenderRole)) {
	case "admin", "system":
		updates["user_unread"] = true
		updates["admin_unread"] = false
	default:
		updates["user_unread"] = false
		updates["admin_unread"] = true
	}
	nextStatus = strings.TrimSpace(strings.ToLower(nextStatus))
	if nextStatus != "" {
		if !IsValidTicketStatus(nextStatus) {
			return errors.New("invalid ticket status")
		}
		updates["status"] = nextStatus
		if nextStatus == TicketStatusClosed {
			updates["closed_at"] = message.CreatedAt
		} else {
			updates["closed_at"] = int64(0)
		}
	}

	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(message).Error; err != nil {
			return err
		}
		return tx.Model(&Ticket{}).Where("id = ?", ticketId).Updates(updates).Error
	})
}

func UpdateTicketStatus(ticketId int, status string) error {
	if ticketId <= 0 {
		return errors.New("invalid ticket id")
	}
	return UpdateTicketStatusWithFlags(ticketId, status, true, false)
}

func UpdateTicketStatusWithUnread(ticketId int, status string, userUnread bool) error {
	return UpdateTicketStatusWithFlags(ticketId, status, userUnread, false)
}

func UpdateTicketStatusWithFlags(ticketId int, status string, userUnread bool, clearAdminUnread bool) error {
	if ticketId <= 0 {
		return errors.New("invalid ticket id")
	}
	status = strings.TrimSpace(strings.ToLower(status))
	if !IsValidTicketStatus(status) {
		return errors.New("invalid ticket status")
	}
	now := time.Now().Unix()
	updates := map[string]any{
		"status":      status,
		"updated_at":  now,
		"user_unread": userUnread,
	}
	if clearAdminUnread {
		updates["admin_unread"] = false
	}
	if status == TicketStatusClosed {
		updates["closed_at"] = now
	} else {
		updates["closed_at"] = int64(0)
	}
	return DB.Model(&Ticket{}).Where("id = ?", ticketId).Updates(updates).Error
}

func CloseTicketWithSystemMessage(ticketId int, systemMessage string) error {
	return CloseTicketWithSystemMessageForActor(ticketId, systemMessage, "system")
}

func CloseTicketWithSystemMessageForActor(ticketId int, systemMessage string, actorRole string) error {
	if ticketId <= 0 {
		return errors.New("invalid ticket id")
	}
	systemMessage = strings.TrimSpace(systemMessage)
	if systemMessage == "" {
		systemMessage = "System: Ticket closed."
	}
	now := time.Now().Unix()
	return DB.Transaction(func(tx *gorm.DB) error {
		ticket := &Ticket{}
		if err := tx.First(ticket, "id = ?", ticketId).Error; err != nil {
			return err
		}
		if ticket.Status == TicketStatusClosed {
			return nil
		}
		message := &TicketMessage{
			TicketId:   ticketId,
			SenderId:   0,
			SenderName: "系统",
			SenderRole: "system",
			Content:    systemMessage,
			Images:     "[]",
			CreatedAt:  now,
		}
		if err := tx.Create(message).Error; err != nil {
			return err
		}
		updates := map[string]any{
			"status":        TicketStatusClosed,
			"last_reply_at": now,
			"updated_at":    now,
			"closed_at":     now,
		}
		actorRole = strings.TrimSpace(strings.ToLower(actorRole))
		switch actorRole {
		case "user":
			updates["user_unread"] = false
			updates["admin_unread"] = false
		case "admin", "system":
			updates["user_unread"] = true
			updates["admin_unread"] = false
		default:
			updates["user_unread"] = true
			updates["admin_unread"] = false
		}
		return tx.Model(&Ticket{}).Where("id = ?", ticketId).Updates(updates).Error
	})
}

func MarkTicketReadByUser(ticketId int, userId int) error {
	if ticketId <= 0 || userId <= 0 {
		return errors.New("invalid ticket id")
	}
	result := DB.Model(&Ticket{}).Where("id = ? AND user_id = ? AND user_unread = ?", ticketId, userId, true).Update("user_unread", false)
	if result.Error == nil && result.RowsAffected > 0 {
		common.NotifyConsoleUser(userId, common.ConsoleTicketUnread)
	}
	return result.Error
}

func MarkTicketReadByAdmin(ticketId int) error {
	if ticketId <= 0 {
		return errors.New("invalid ticket id")
	}
	result := DB.Model(&Ticket{}).Where("id = ? AND admin_unread = ?", ticketId, true).Update("admin_unread", false)
	if result.Error == nil && result.RowsAffected > 0 {
		common.NotifyTicketAdminsRead()
	}
	return result.Error
}

func CountUnreadUserTickets(userId int) (int64, error) {
	if userId <= 0 {
		return 0, errors.New("invalid user id")
	}
	var count int64
	err := DB.Model(&Ticket{}).Where("user_id = ? AND user_unread = ?", userId, true).Count(&count).Error
	return count, err
}

func CountUnreadAdminTickets() (int64, error) {
	var count int64
	err := DB.Model(&Ticket{}).
		Where("admin_unread = ?", true).
		Where("status <> ?", TicketStatusClosed).
		Count(&count).Error
	return count, err
}

func DeleteClosedTicketsBefore(timestamp int64) (int64, error) {
	if timestamp <= 0 {
		return 0, nil
	}
	var deleted int64
	err := DB.Transaction(func(tx *gorm.DB) error {
		var ids []int
		if err := tx.Model(&Ticket{}).
			Where(
				"status = ? AND ((closed_at > 0 AND closed_at <= ?) OR (closed_at = 0 AND updated_at > 0 AND updated_at <= ?))",
				TicketStatusClosed,
				timestamp,
				timestamp,
			).
			Pluck("id", &ids).Error; err != nil {
			return err
		}
		if len(ids) == 0 {
			return nil
		}
		if err := tx.Where("ticket_id IN ?", ids).Delete(&TicketMessage{}).Error; err != nil {
			return err
		}
		result := tx.Where("id IN ?", ids).Delete(&Ticket{})
		if result.Error != nil {
			return result.Error
		}
		deleted = result.RowsAffected
		return nil
	})
	return deleted, err
}
