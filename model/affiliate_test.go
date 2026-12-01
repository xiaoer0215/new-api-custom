package model

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestReviewAffiliateWithdrawalRequiresReasonForRejection(t *testing.T) {
	_, err := ReviewAffiliateWithdrawal(
		1,
		1,
		AffiliateWithdrawalStatusRejected,
		"  ",
	)

	require.EqualError(t, err, "review note is required when rejecting a withdrawal")
}
