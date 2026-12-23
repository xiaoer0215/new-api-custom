## v1.0.37 release notes

### models.dev pricing

- Read the exact first-party model price from models.dev when editing a model.
- Preserve input, output, cache-read, cache-write, and context-tier prices without rounding or reseller-price substitution.
- Fill a draft first and require confirmation before saving. Missing source fields are cleared, while explicit zero prices remain enabled.
- Legacy token pricing with context tiers is converted to an expression draft so every returned tier is retained.
- Keep the pricing editor usable on desktop, tablet, and mobile widths.

[Compare v1.0.36 and v1.0.37](https://github.com/xiaoer0215/new-api-custom/compare/v1.0.36...v1.0.37)
