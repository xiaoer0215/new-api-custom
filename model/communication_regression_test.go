package model

import (
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestCommunicationRecipientSelectionAndTicketOwnership(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "communications.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	previousDB := DB
	DB = db
	t.Cleanup(func() { DB = previousDB; _ = connection.Close() })
	require.NoError(t, db.AutoMigrate(&User{}, &Ticket{}, &TicketMessage{}))
	users := []User{
		{Id: 1, Username: "recipient-one", AffCode: "fixture-1", Status: common.UserStatusEnabled, Quota: 20},
		{Id: 2, Username: "recipient-two", AffCode: "fixture-2", Status: common.UserStatusEnabled, Quota: 0},
		{Id: 3, Username: "disabled-user", AffCode: "fixture-3", Status: common.UserStatusDisabled, Quota: 20},
	}
	require.NoError(t, db.Create(&users).Error)
	for _, test := range []struct {
		name, mode, ids string
		from, to        int
		skipZero        bool
		want            []int
	}{
		{"specific ids", "ids", "1,2,3", 0, 0, false, []int{1, 2}},
		{"id range", "range", "", 1, 3, false, []int{1, 2}},
		{"reversed range", "range", "", 3, 1, false, []int{1, 2}},
		{"zero balance filter", "ids", "1,2", 0, 0, true, []int{1}},
		{"missing recipient", "ids", "88", 0, 0, false, []int{}},
	} {
		t.Run(test.name, func(t *testing.T) {
			targets, err := GetMailBroadcastTargets(test.mode, test.ids, test.from, test.to, 30, test.skipZero)
			require.NoError(t, err)
			ids := make([]int, 0, len(targets))
			for _, target := range targets {
				ids = append(ids, target.Id)
			}
			assert.Equal(t, test.want, ids)
		})
	}
	t.Run("admin initiates conversation for selected user", func(t *testing.T) {
		ticket := &Ticket{UserId: 1, Username: "recipient-one", Title: "Account support"}
		message := &TicketMessage{SenderId: 100, SenderName: "support", SenderRole: "admin", Content: "An account review is ready for you."}
		require.NoError(t, CreateTicket(ticket, message))
		var stored Ticket
		require.NoError(t, db.First(&stored, ticket.Id).Error)
		assert.Equal(t, 1, stored.UserId)
		assert.True(t, stored.UserUnread)
		assert.False(t, stored.AdminUnread)
		var first TicketMessage
		require.NoError(t, db.Where("ticket_id = ?", ticket.Id).First(&first).Error)
		assert.Equal(t, 100, first.SenderId)
		assert.Equal(t, "admin", first.SenderRole)
	})
	t.Run("user initiated ticket is unread by administrators", func(t *testing.T) {
		ticket := &Ticket{UserId: 1, Username: "recipient-one", Title: "Help with account"}
		require.NoError(t, CreateTicket(ticket, &TicketMessage{SenderId: 1, SenderRole: "user", Content: "Please help me with my account."}))
		assert.False(t, ticket.UserUnread)
		assert.True(t, ticket.AdminUnread)
	})
}
