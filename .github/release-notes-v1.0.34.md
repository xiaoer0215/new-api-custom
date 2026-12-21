## v1.0.34 release notes

### Dashboard and usage logs

- Compare tokens, requests, and Credits together by default. Switch between daily and hourly trends, inspect input and output tokens, and see which models account for the most usage.
- Explore up to a year of activity. Select a day or model to open your own usage logs. Day links cover the last 90 days or the site's shorter query window.
- See your balance in the configured currency and in Credits. The estimated time remaining uses the past 24 hours of consumption. Only **Go to wallet** opens the wallet from the balance card.
- Keep request counts, RPM, and TPM readable on smaller screens. Usage summaries now match the log filter's exact model names and `%` wildcards.

### Conversation routing and channel monitoring

- Keep identifiable conversations on a healthy channel and update the selection after successful failover. Existing custom affinity rules are preserved.
- With dynamic priority enabled, distribute new sessions using channel health, current load, time to first output, throughput, stream completion, and cache hits.
- Temporarily pause the affected model on a channel when an upstream Responses endpoint incorrectly reports a missing tool call ID. A successful matching probe or expiry clears the pause.
- Show which models are paused in the channel monitor. Channels with other eligible models in the current view remain eligible for balance reporting.

### Retry and refund fixes

- Prevent retries after response output starts or when a Responses continuation requires the original upstream.
- Restore subscription quota and record the refund in one transaction, avoiding a stall when only one database connection is available.

[Compare v1.0.33 and v1.0.34](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.33...v1.0.34)
