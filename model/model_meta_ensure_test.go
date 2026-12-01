package model

import (
	"path/filepath"
	"testing"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestEnsureModelMetadataCreatesExactVisibleModelAndIsIdempotent(t *testing.T) {
	previousDB := DB
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "metadata.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&Model{}, &Option{}, &Channel{}, &Ability{}))
	DB = db
	t.Cleanup(func() {
		DB = previousDB
		connection, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, connection.Close())
	})

	first, err := EnsureModelMetadata("gpt-custom")
	require.NoError(t, err)
	second, err := EnsureModelMetadata("gpt-custom")
	require.NoError(t, err)
	assert.Equal(t, first.Id, second.Id)
	assert.Equal(t, NameRuleExact, second.NameRule)
	assert.Equal(t, 1, second.Status)
	assert.Equal(t, 0, second.SyncOfficial)

	_, err = EnsureModelMetadata(" ")
	assert.Error(t, err)
}
