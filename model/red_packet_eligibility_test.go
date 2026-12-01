package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRandomRedPacketQuotaUsesCentsAndPaysSinglePacketInFull(t *testing.T) {
	centQuota := redPacketCentQuota()
	total := int(common.QuotaPerUnit)

	amount, err := randomRedPacketQuota(total, 1)
	require.NoError(t, err)
	assert.Equal(t, total, amount)

	for range 20 {
		amount, err = randomRedPacketQuota(total, 10)
		require.NoError(t, err)
		assert.GreaterOrEqual(t, amount, centQuota)
		assert.LessOrEqual(t, amount, 2*(total/10))
		assert.Zero(t, amount%centQuota)
	}
}

func TestRedPacketEligibilityUsesAnyOrAllConditions(t *testing.T) {
	user := &User{Id: 7, Group: "vip", CreatedAt: 900, UsedQuota: 50}

	anyPacket := &RedPacket{
		MinRegistrationDays: 2,
		MinConsumedQuota:    100,
		EligibilityMode:     "any",
	}
	assert.Empty(t, anyPacket.eligibilityReasons(user, 900+2*86400, "", "", nil))

	allPacket := *anyPacket
	allPacket.EligibilityMode = "all"
	reasons := allPacket.eligibilityReasons(user, 900+2*86400, "", "", nil)
	require.Len(t, reasons, 1)
	assert.Contains(t, reasons[0], "consumed quota")
}

func TestRedPacketEligibilityAppliesGroupsAndLists(t *testing.T) {
	packet := &RedPacket{
		AllowedGroups:    "vip,svip",
		WhitelistUserIds: "7,8",
		BlacklistUserIds: "7",
	}
	user := &User{Id: 7, Group: "vip"}

	reasons := packet.eligibilityReasons(user, 1000, "", "", nil)
	require.Len(t, reasons, 1)
	assert.Equal(t, "account is blacklisted", reasons[0])

	user.Id = 9
	reasons = packet.eligibilityReasons(user, 1000, "", "", nil)
	require.Len(t, reasons, 1)
	assert.Equal(t, "account is not on the whitelist", reasons[0])

	user.Id = 8
	user.Group = "default"
	reasons = packet.eligibilityReasons(user, 1000, "", "", nil)
	require.Len(t, reasons, 1)
	assert.Equal(t, "user group is not eligible", reasons[0])
}
