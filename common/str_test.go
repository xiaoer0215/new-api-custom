package common

import "testing"

func TestNormalizeBillingPreferenceDefaultsToWalletFirst(t *testing.T) {
	if got := NormalizeBillingPreference(""); got != "wallet_first" {
		t.Fatalf("empty preference = %q, want wallet_first", got)
	}
	if got := NormalizeBillingPreference("unknown"); got != "wallet_first" {
		t.Fatalf("unknown preference = %q, want wallet_first", got)
	}
	if got := NormalizeBillingPreference("subscription_first"); got != "subscription_first" {
		t.Fatalf("explicit preference = %q, want subscription_first", got)
	}
}
