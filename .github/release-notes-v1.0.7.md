- Schedule channel quality tests by group and model, or run a test manually. Channel Monitor shows the generated SVG and the last 48 hours of results. An optional independent judge can temporarily block a degraded channel and restore it after a passing retest.
- Fix duplicate link rows on custom homepages. Transparent navigation now adapts its text and icons to the background while preserving the original logo colors.
- Show the rollback copy's location and estimated size on the custom update page. On Ubuntu Docker hosts, the updated host service retains the current and previous managed images and cleans up older unused images after a successful rollout.

To enable the new Docker storage reporting and cleanup on an existing host, update `deploy/custom-update-worker.py` and restart the `new-api-update` service.

[Full changelog](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.6...v1.0.7)
