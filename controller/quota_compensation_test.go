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
package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestQuotaCompensationGrantAppliesMultiplierAndWalletBounds(t *testing.T) {
	got, err := quotaCompensationGrant(1_000_000, 1.5)
	require.NoError(t, err)
	assert.Equal(t, 1_500_000, got)

	got, err = quotaCompensationGrant(int64(common.MaxWalletQuota), 2)
	assert.Error(t, err)
	assert.Zero(t, got)

	got, err = quotaCompensationGrant(1, 0.1)
	assert.Error(t, err)
	assert.Zero(t, got)
}
