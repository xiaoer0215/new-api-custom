package model

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestUpstreamMonitorSamplesAndCredentialBinding(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "upstream.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	old := DB
	DB = db
	t.Cleanup(func() { DB = old; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&Channel{}, &UpstreamBalanceSample{}, &UpstreamLogin{}, &UpstreamAlertRule{}, &UpstreamAlertAck{}))
	ctx := context.Background()
	now := time.Now()
	require.NoError(t, db.Create(&Channel{Id: 1, Name: "test", Balance: 3, BalanceUpdatedTime: now.Unix()}).Error)
	for i := 0; i < 2; i++ {
		require.NoError(t, SampleUpstreamBalances(ctx, now))
	}
	samples, err := GetUpstreamMonitorHistory(ctx)
	require.NoError(t, err)
	require.Len(t, samples, 1)
	require.NotNil(t, samples[0].Amount)
	assert.Equal(t, 3.0, *samples[0].Amount)
	type session struct{ Token string }
	want := session{"test-session-fixture"}
	require.NoError(t, SaveUpstreamLogin(ctx, 1, 1, "sub2api https://example.org", want))
	var saved UpstreamLogin
	require.NoError(t, db.First(&saved).Error)
	assert.NotContains(t, saved.Ciphertext, want.Token)
	var got session
	require.NoError(t, ReadUpstreamLogin(ctx, 1, 1, "sub2api https://example.org", &got))
	assert.Equal(t, want, got)
	assert.Error(t, ReadUpstreamLogin(ctx, 1, 1, "sub2api https://different.example", &got))
	assert.Error(t, ReadUpstreamLogin(ctx, 2, 1, "sub2api https://example.org", &got))
}
