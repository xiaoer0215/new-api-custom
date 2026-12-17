## v1.0.27 release notes

This release updates the console, API key management, usage logs, account notifications, subscriptions, and channel monitoring. **Administrators should review the [upgrade notes](#upgrade-notes-for-administrators)** for changes to log retention and removed API endpoints.

### Console and site appearance

- The console, admin settings, and public pages now share typography, spacing, cards, tables, and status labels. The dashboard, home page, rankings, image generator, sign-in and registration pages, setup wizard, and error pages adapt to different screen sizes.
- The site serves Public Sans and Noto Sans SC locally and includes both font licenses. Mixed Chinese and English text, currency amounts, percentages, and table values are easier to read.
- Saved theme colors and corner radii now apply before the first paint. This fixes a flash of the default color on refresh, inconsistent corners across controls, and dark outlines around the site logo on dark backgrounds.
- The sidebar keeps the current page highlighted as the pointer moves. Icons retain their animations. Navigation labels for usage logs, support tickets, and the message inbox are now consistent. Tickets and messages each have a red unread counter.
- Buttons and selections follow the site theme. Success, warning, error, and low-balance indicators use distinct colors. The top-up link sits beside the balance warning, including on narrow screens.

### API keys and integration guides

- Quick Start checks the latency of default and backup endpoints automatically. You can rerun a check or copy an endpoint in one click. Addresses, latency readings, and error indicators align across rows. Even when the displayed address is shortened, the clipboard receives the full URL.
- Filter keys by status or group, and enable or disable them individually or in bulk. Search by key name, group name, group display name, or the last four characters of a key. Search handles common English typos. Asterisks mask key values, and the group selector has a subtle border.
- The create and edit forms clearly mark the key name as required. You can create a disabled key and enable it later.
- Manage quota, expiration, IP allowlists, model access, and quota lookup permissions in one place. Enabling model restrictions requires at least one model. Automatic group selection supports the global order or a custom order and updates the cross-group retry setting accordingly.
- Choose whether to show a key only at creation or allow later retrieval with your account password. If you have no password, a shortcut opens account security settings.
- The integration guide opens to Magpie by default and includes updated key and model selectors. CC Switch and Magpie have clearer import instructions. AI Helper lets you choose an endpoint and lists models allowed by the key's groups and restrictions.

### Usage and audit logs

- Usage summaries follow the selected date range. Switch between cost, request count, and token trends, or expand the cost breakdown by model. The remaining-balance ring is sharper and stays clear on hover. RPM and TPM are easier to scan.
- Search by model name, token name, group, request ID, or upstream request ID. Administrators can also search by username or channel ID and switch between all users and their own activity.
- Non-admin users now see token names and groups in separate columns. Log details show the request IP when recorded. The layout reduces duplicate labels for total duration, time to first token, throughput, cache usage, cost, and billing source.
- Updated date selection, exports, task logs, failure details, and mobile filters. Fixed overlapping highlights at the ends of a date range and simplified time zone labels. Audit details now include the sign-in method.

### Message inbox and account notifications

- The message list and reading pane sit next to the sidebar. Browse by category icon, search messages, or filter for unread items. System notifications show the event time, with relevant actions directly below the message.
- The inbox sends a sign-in alert only when the IP address changes. The alert includes the new IP address and sign-in method. The first recorded address and repeated sign-ins from the same address trigger no alerts.
- Wallet top-up receipts show the amount actually credited. Refund deductions and redemption credits trigger their own receipts. Older top-up messages display amounts more clearly.
- PRO activations and wallet subscriptions have separate receipts, payment details, and links to the relevant page. Payment redirects follow the same distinction. The inbox displays older receipts in the new format when it can identify the purchase unambiguously, leaving stored records intact.
- Administrators can categorize broadcasts as announcements, feature updates, billing, security, or service notices. Delivery reports include failures. System-generated notifications are read-only.

### Support tickets, PRO membership, and profile settings

- The ticket list and conversation pane share a consistent layout, with clearer replied and closed labels, red unread dots, system messages, and saved replies.
- Paste images with **Ctrl+V** or **⌘V** when opening or replying to a ticket. Pasted and uploaded images share the same limits of 5 MB per image and six images per submission.
- The redesigned PRO page groups your current plan, expiration date, and rate together. It also makes benefits, recommended plans, prices, and subscription actions easier to compare.
- Profile settings now organize the account overview, balance, quota, check-in calendar, notification preferences, and sidebar options more clearly. Account security and password changes have updated layouts.

### Model pricing, status board, and playground

- The model catalog uses consistent table and card layouts. Updated group selection, search, pricing units, and cost estimates. Discounts use the same format in every language, such as `85% off`.
- Model details include clearer breadcrumbs, API documentation, performance metrics, and dynamic pricing breakdowns. Price history groups related changes by time and shows previous and current prices for input, output, caching, images, and audio.
- The status board header now shows the site logo. The overview, group health, success rates, and response times use a consistent layout and distinct colors for healthy, degraded, and unavailable services.
- The playground shows model-specific icons in the model picker and on replies. Create, switch, or delete conversations. The browser stores up to 20 conversations locally.

### Channel and upstream monitoring

- Channel table headers align with their values, and fewer cells wrap across lines. Each row shows one primary status badge. Success rate indicators, failure counts, and trend charts use clearer colors.
- Large balances use K, M, and B. The monitor shows time since the last request in hours for the first day and in days thereafter. It uses existing logs to recover the latest request time after a reporting window change or monitor reset.
- Every five minutes, the primary node checks which balances need refreshing across New API, Sub2API, and eligible OpenAI channels with a configured balance query or a previous reading. It skips disabled, manually blocked, multi-key, and negative-priority channels. Failed queries preserve the previous balance.
- Upstream monitoring identifies disabled and excluded channels. Updated balance sorting, automatic refreshes, site associations, and progress reporting for bulk updates.
- Task plugin channels now save advanced options for service tier, storage, safety identifiers, inference region, and speed.

### Loading, compatibility, and languages

- The home page displays cached content first and loads the rich text renderer on demand. Returning to the browser window refreshes stale data automatically.
- Sign-in and registration artwork now supports a restricted set of SVG `animate` and `animateTransform` effects. Validation still checks external references and unsafe attributes.
- Updated system information, update notices, custom update sources, and log maintenance pages. Fixed language fallback, page titles, and light and dark theme inconsistencies.
- Expanded translations for message categories, membership, support tickets, API keys, logs, and monitoring in Simplified Chinese, Traditional Chinese, English, French, Japanese, Russian, and Vietnamese.

### Upgrade notes for administrators

- **The most recent 90 days of logs are protected.** Database cleanup and background jobs can delete only records older than 90 days. Server log cleanup preserves recent files whether it runs by age or file count. Invalid timestamps and retention periods that exceed the supported range are rejected.
- When ClickHouse log expiration is enabled, positive values of `LOG_SQL_CLICKHOUSE_TTL_DAYS` below 90 take effect as 90 days. Expiration stays disabled if it was already off.
- **Update integrations that use the removed endpoints.** This release removes the account automation, credential inspection, and Excel authorization pages, the related background inspection jobs, and the routes under `/api/channel/ops-automation`, `/api/channel/credential-guard`, and `/api/channel/excel-grants`.
- Account OAuth templates no longer override the group, priority, or weight of new Codex channels. Automatic migrations skip tables for the removed features and preserve existing data. The site message table gains a category field.

[Compare v1.0.26 and v1.0.27](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.26...v1.0.27)
