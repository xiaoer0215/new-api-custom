package model

import (
	"context"
	"path/filepath"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupBotProtectionTest(t *testing.T) string {
	t.Helper()
	previousDB := DB
	previousMain, previousLog := common.MainDatabaseType(), common.LogDatabaseType()
	dsn := filepath.Join(t.TempDir(), "bot-protection.db")
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&BotProtectionState{}))
	connection, err := db.DB()
	require.NoError(t, err)
	connection.SetMaxOpenConns(1)
	DB = db
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, previousLog)
	t.Cleanup(func() { DB = previousDB; common.SetDatabaseTypes(previousMain, previousLog); _ = connection.Close() })
	return dsn
}

func TestBotProtectionSameIPLimitsAndSeparateChanges(t *testing.T) {
	setupBotProtectionTest(t)
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	req := BotProtectionRequest{Browser: "browser-a", IP: "ip-a", Account: "account-a", Operation: "send"}
	const start int64 = 2000000000
	for _, test := range []struct {
		offset int64
		code   string
		wait   int64
	}{
		{0, "", 0}, {59, "BOT-429", 1}, {60, "", 0}, {120, "", 0}, {180, "BOT-429", 3420}, {3600, "", 0},
	} {
		decision, err := TakeBotProtectionAllowance(context.Background(), req, config, start+test.offset)
		require.NoError(t, err)
		assert.Equal(t, test.code, decision.Code, "offset %d", test.offset)
		assert.Equal(t, test.wait, decision.RetryAfter)
	}
	req.Operation = "change"
	decision, err := TakeBotProtectionAllowance(context.Background(), req, config, start+3600)
	require.NoError(t, err)
	assert.Empty(t, decision.Code, "a sent code can be used immediately")
}

func TestBotProtectionChangedIPStaysStrictAfterReturningToOriginalIP(t *testing.T) {
	setupBotProtectionTest(t)
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	req := BotProtectionRequest{Browser: "browser-a", IP: "ip-a", Account: "account-a", Operation: "send"}
	const start int64 = 2000000000
	for _, test := range []struct {
		offset   int64
		ip, code string
		wait     int64
	}{
		{0, "ip-a", "", 0}, {60, "ip-b", "BOT-429", 240},
		{120, "ip-a", "BOT-429", 180}, {300, "ip-b", "", 0},
		{600, "ip-a", "BOT-429", 3000}, {3600, "ip-b", "", 0},
	} {
		req.IP = test.ip
		decision, err := TakeBotProtectionAllowance(context.Background(), req, config, start+test.offset)
		require.NoError(t, err)
		assert.Equal(t, test.code, decision.Code, "offset %d", test.offset)
		assert.Equal(t, test.wait, decision.RetryAfter)
	}
}

func TestBotProtectionTargetLimitSurvivesBrowserChangesAndDatabaseReopen(t *testing.T) {
	dsn := setupBotProtectionTest(t)
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	req := BotProtectionRequest{Browser: "browser-a", IP: "ip-a", Account: "account-a", Operation: "send"}
	secret, err := BotProtectionSigningSecret(context.Background())
	require.NoError(t, err)
	_, err = TakeBotProtectionAllowance(context.Background(), req, config, 2000000000)
	require.NoError(t, err)
	reopened, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	connection, err := reopened.DB()
	require.NoError(t, err)
	t.Cleanup(func() { _ = connection.Close() })
	DB = reopened
	reopenedSecret, err := BotProtectionSigningSecret(context.Background())
	require.NoError(t, err)
	assert.Equal(t, secret, reopenedSecret)
	req.Browser = "browser-b"
	decision, err := TakeBotProtectionAllowance(context.Background(), req, config, 2000000010)
	require.NoError(t, err)
	assert.Equal(t, "BOT-429", decision.Code)
	assert.EqualValues(t, 50, decision.RetryAfter)
}

func TestBotProtectionFourthRecoveryAccountBlocksDespiteSendRateLimit(t *testing.T) {
	setupBotProtectionTest(t)
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled, config.RecoveryGuardEnabled = true, true
	const start int64 = 2000000000
	req := BotProtectionRequest{Browser: "browser-a", IP: "ip-a", Operation: "send", Recovery: true}
	for index, account := range []string{"hash-a", "hash-a", "hash-b", "hash-c", "hash-d"} {
		req.Account, req.Label = account, account[:1]+"***@example.com"
		decision, err := TakeBotProtectionAllowance(context.Background(), req, config, start+int64(index))
		require.NoError(t, err)
		if index == 4 {
			assert.Equal(t, "BOT-403", decision.Code)
			assert.Len(t, decision.Accounts, 4)
			assert.EqualValues(t, 86400, decision.RetryAfter)
		} else if index > 0 {
			assert.Equal(t, "BOT-429", decision.Code)
		}
	}
	req.IP, req.Account, req.Operation = "ip-b", "hash-a", "change"
	decision, err := TakeBotProtectionAllowance(context.Background(), req, config, start+100)
	require.NoError(t, err)
	assert.Equal(t, "BOT-403", decision.Code)
	assert.EqualValues(t, 86304, decision.RetryAfter, "blocked attempts do not extend the block")
	decision, err = TakeBotProtectionAllowance(context.Background(), req, config, start+86404)
	require.NoError(t, err)
	assert.Empty(t, decision.Code)
}

func TestBotProtectionConcurrentRequestsConsumeOnlyOneSlot(t *testing.T) {
	setupBotProtectionTest(t)
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	req := BotProtectionRequest{Browser: "browser-a", IP: "ip-a", Account: "account-a", Operation: "send"}
	results := make(chan BotProtectionDecision, 4)
	errors := make(chan error, 4)
	var group sync.WaitGroup
	for range 4 {
		group.Add(1)
		go func() {
			defer group.Done()
			decision, err := TakeBotProtectionAllowance(context.Background(), req, config, 2000000000)
			results <- decision
			errors <- err
		}()
	}
	group.Wait()
	close(results)
	close(errors)
	for err := range errors {
		require.NoError(t, err)
	}
	allowed := 0
	for decision := range results {
		if decision.Code == "" {
			allowed++
		} else {
			assert.Equal(t, "BOT-429", decision.Code)
		}
	}
	assert.Equal(t, 1, allowed)
}

func TestBotProtectionDisabledRulesDoNotAccessDatabase(t *testing.T) {
	previousDB := DB
	DB = nil
	t.Cleanup(func() { DB = previousDB })
	decision, err := TakeBotProtectionAllowance(context.Background(), BotProtectionRequest{}, system_setting.DefaultBotProtectionConfig(), 2000000000)
	require.NoError(t, err)
	assert.Empty(t, decision.Code)
}
