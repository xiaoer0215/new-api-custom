## v1.0.28 release notes

This release integrates upstream **v1.0.0-rc.53** while retaining this fork's account, billing, routing, and console customizations. It also completes the requested console, mobile, refresh, and log-retention updates.

### Console, themes, and responsive layouts

- Apply a lightweight enterprise SaaS layout consistently across public pages, the user console, and administration settings.
- Keep saved theme selection through refreshes. Use functional colors for success, warning, error, membership, and unread states while keeping the surrounding controls compatible with the selected theme.
- Refine the profile, PRO membership, wallet, usage log, support ticket, and message inbox layouts on desktop and mobile. PRO purchase messages remain distinct from wallet subscription receipts.
- Center the startup transition in the browser viewport around the saved site logo and system name. Keep it as a lightweight page-loading state with no separate card or user-facing feature.
- Keep the PRO crown marker legible beside account avatars in the header and sidebar.
- Show unread message and support-ticket counts without requiring a full page reload. Keep ticket identity and system-message colors readable in both light and dark themes.
- Preserve the site logo in the status board header and keep logo assets legible across theme backgrounds.

### API keys, documentation, and account access

- Use the documentation URL configured in system settings for Quick Start, with `/docs` as the fallback.
- Keep endpoint, latency, and status fields aligned. Hide the desktop integration action on phone layouts and retain the visible endpoint information.
- Improve mobile key-list and wallet-order layouts, message navigation, and language switching.
- Widen the API key name field, allow group settings to wrap on smaller screens, and sharpen the protected-key status indicators.
- Show new pricing models with a red status label and use clear iconography for price-table sorting.
- Enable IP logging when an account has no saved preference, while preserving an explicit opt-out.
- Limit new account names to 32 characters and retain the configured language and theme preferences.

### Usage, pricing, and monitoring

- Refresh live usage-log views every minute. Historical ranges do not poll in the background.
- Refresh channel-monitor data every two minutes and remove its periodic page-level channel test task. The overview announcement keeps its existing event-triggered behavior.
- Let administrators choose the channel-monitor table page size and apply that count to the visible rows.
- Keep usage-log filters and export controls aligned, and use a clearer export action and mobile table sorting indicators.
- Use the configured currency symbol in usage charts and summaries. Clarify chart legends and use solid chart points for selected data.
- Keep pricing list and detail success-rate views on the same sampling logic. When no new request arrives, continue showing the latest successful sample for up to 48 hours.
- Enforce a 90-day minimum retention window in both database-log cleanup and server-log cleanup. File-count cleanup also preserves files from the last 90 days.
- Improve mobile usage-log cards, stream labels, grouping badges, request tags, and ticket status labels.

### Operations and upstream compatibility

- Process large email broadcasts as background tasks and allow the console to recover accepted jobs after a gateway timeout without submitting them twice.
- Notify open console views when supported account, message, and balance state changes occur.
- Preserve post-settlement balance checks for low-balance reminders and keep quota accounting consistent when subscription-backed tasks settle.
- Integrate upstream RC53 authentication, provider, plugin, and request-conversion updates while retaining local registration, routing, and compensation behavior.
- Add read-only plugin routes for model and upstream-resource discovery, richer task-plugin batch misses and error formatting, and per-plugin concurrency settings.
- Add an opt-in channel policy to refund streaming failures that produce no output and retry on another channel while the client stream remains open. Claude and Bedrock retries now account for output already delivered to clients.
- Support OpenAI custom tools across Chat Completions and Responses conversion, and update GPT-6 parameter handling, Alibaba's Happywan video model, and Vidu watermarked artifact selection.
- Fix Doubao and Bailian task-plugin mappings, restore VolcEngine model discovery, and improve unfinished-task polling and upstream pricing pagination.
- Fix streamed OpenAI content-filter responses and Responses error handling for missing stream state.

### Upgrade notes

- Database and server-log cleanup reject cutoffs shorter than 90 days. Logs and files within the protected period remain in place.
- The channel monitor no longer starts a recurring page-level channel test. Manual tests remain available.
- Quick Start uses the configured documentation address when present and `/docs` otherwise.

[Compare v1.0.27 and v1.0.28](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.27...v1.0.28)
