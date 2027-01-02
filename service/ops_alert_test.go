package service

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupOperationsEmailDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	prevDB, prevLanguage := model.DB, common.DefaultLanguage
	model.DB, common.DefaultLanguage = db, "zh-CN"
	common.OptionMapRWMutex.Lock()
	prevOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		model.DB, common.DefaultLanguage = prevDB, prevLanguage
		common.OptionMapRWMutex.Lock()
		common.OptionMap = prevOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, conn.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.OpsAlert{}, &model.OpsAlertSettings{},
		&model.AccountNotificationSettings{}, &model.AccountReminder{}, &model.Channel{},
		&model.UpstreamAlertRule{}, &model.UpstreamAlertAck{}))
	return db
}

func TestOpsAlertEmailsUseRecipientLanguageAndPreserveRecovery(t *testing.T) {
	db := setupOperationsEmailDB(t)
	recipient := "ops@example.test"
	user := model.User{Username: "operator", Email: recipient, AffCode: "ops", Setting: `{"language":"zh-TW"}`}
	require.NoError(t, db.Create(&user).Error)
	alert := model.OpsAlert{
		Kind: "load", Critical: true, Target: "A&B <East>", ChannelID: 7, Unit: "%",
		Reading: 100, Threshold: 80, EmailState: "pending",
	}
	require.NoError(t, db.Create(&alert).Error)
	ctx := context.Background()
	var sent int
	var title, body string
	send := func(subject, address, content string) error {
		sent++
		assert.Equal(t, recipient, address)
		title, body = subject, content
		return nil
	}
	require.NoError(t, deliverOpsAlertEmails(ctx, recipient, send))
	assert.Equal(t, 1, sent)
	assert.Contains(t, title, "嚴重警示")
	assert.Contains(t, body, "通道負載")
	assert.Contains(t, body, "A&amp;B &lt;East&gt; (#7)")
	assert.NotContains(t, body, "&amp;amp;")
	assert.Contains(t, body, "目前數值：100 %")
	assert.Contains(t, body, "警示門檻：80 %")
	require.NoError(t, db.First(&alert, alert.ID).Error)
	assert.Equal(t, "sent", alert.EmailState)

	// A recovery notification uses the current preference and the recovered reading.
	require.NoError(t, db.Model(&user).Update("setting", `{"language":"fr"}`).Error)
	require.NoError(t, db.Model(&alert).Updates(map[string]any{"reading": 20, "recovered_at": 42, "recovery_email": "pending"}).Error)
	require.NoError(t, deliverOpsAlertEmails(ctx, recipient, send))
	require.NoError(t, deliverOpsAlertEmails(ctx, recipient, send))
	assert.Equal(t, 2, sent)
	assert.Contains(t, title, "Alert resolved")
	assert.NotContains(t, title, "Critical")
	assert.Contains(t, body, "Capacity usage")
	assert.Contains(t, body, "Current reading: 20 %")
	assert.Contains(t, body, "Threshold: 80 %")
	require.NoError(t, db.First(&alert, alert.ID).Error)
	assert.Equal(t, "sent", alert.RecoveryEmail)
}

func TestAccountRemindersUseSiteLanguageAndEscapeOnce(t *testing.T) {
	db := setupOperationsEmailDB(t)
	recipient := "external@example.test"
	require.NoError(t, db.Create(&model.AccountNotificationSettings{ID: 1, Enabled: true, Recipient: recipient}).Error)
	ctx := context.Background()
	for index, tc := range []struct{ language, title, reading, threshold string }{
		{"zh-CN", "上游余额预警", "当前余额：", "告警阈值："},
		{"zh-TW", "上游餘額預警", "目前餘額：", "警示門檻："},
		{"en", "Upstream balance alert", "Current balance: ", "Threshold: "},
	} {
		common.DefaultLanguage = tc.language
		wallet := "wallet-" + tc.language
		reminder := model.AccountReminder{
			ChannelID: 21, Name: "A&B <East>", Amount: 1.5, Unit: "USD & EUR", Threshold: 2.5,
			ReadAt: int64(index + 1), ActiveWallet: &wallet, State: "pending",
		}
		require.NoError(t, db.Create(&reminder).Error)
		var sent int
		send := func(subject, address, content string) error {
			sent++
			assert.Equal(t, recipient, address)
			assert.Contains(t, subject, tc.title)
			assert.Contains(t, content, "A&amp;B &lt;East&gt; (#21)")
			assert.Contains(t, content, tc.reading+"1.5000 USD &amp; EUR")
			assert.Contains(t, content, tc.threshold+"2.5000 USD &amp; EUR")
			assert.NotContains(t, content, "&amp;amp;")
			assert.NotContains(t, content, "<East>")
			return nil
		}
		require.NoError(t, processAccountReminders(ctx, send))
		require.NoError(t, processAccountReminders(ctx, send))
		assert.Equal(t, 1, sent)
		require.NoError(t, db.First(&reminder, reminder.ID).Error)
		assert.Equal(t, "sent", reminder.State)
	}
}
