## v1.0.35 release notes

### Dashboard activity

- Selecting input or output tokens now updates the activity heatmap, legend, daily average, total, and tooltips. The colors match the usage trend and model ranking in light and dark modes.
- Input and output activity uses the same retained logs as the trend for the selected 7 or 30 days, subject to the site's query limit. Total tokens, requests, and Credits still show up to a year of activity.
- Short periods now show labeled daily cells that wrap into rows on smaller screens. If token details fail to load, the dashboard offers a retry and hides the unavailable heatmap.

### Large usage counts

- Large counts now advance through K, M, B, T, P, and E across the dashboard, wallet, usage logs, model catalog, performance metrics, and rankings. For example, 500,047.14M now displays as 500.05B.
- Activity totals and daily averages stay on one line. Hover over either value to see the full number. Billing amounts and per-million token prices are unchanged.

[Compare v1.0.34 and v1.0.35](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.34...v1.0.35)
