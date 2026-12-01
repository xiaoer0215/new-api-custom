# Interface language URLs

The default interface language is configured in the existing language preferences settings (`ForceLanguageEnabled` and `ForcedLanguage`). With no configured default, English is the URL default. No database migration is needed.

The default language has no prefix. Other languages use `en`, `zh`, `zh-TW`, `fr`, `ru`, `ja` or `vi`. For an English-default site, `/wallet` is English and `/zh/wallet` is Simplified Chinese. Changing the default to Chinese makes `/wallet` Chinese and `/en/wallet` English. Explicit URLs for the default language are normalized to the unprefixed route.

An explicit URL language takes priority over the saved preference. At an unprefixed entry, the application restores the account/browser preference or uses the site default. Language selections preserve the page, query string and hash and are stored in the browser and, when signed in, the account. History entries remember their language so back/forward and canonical redirects do not bounce between a saved preference and the default URL.

TanStack Router rewrites keep the internal route tree unchanged. Shared navigation links and the status board, affiliate and legal links produce localized URLs. Authentication returns to the requested page and language. API URLs, OAuth callback endpoints, static files and external payment checkout URLs remain unchanged. Payment return pages without a prefix can restore the saved language.

Existing credits, orders, subscriptions and login sessions are shared across languages. Runtime configuration is read from the existing status API. Unknown language-like path segments are not silently treated as supported languages.

Hidden languages are checked for direct URLs, saved preferences and both language selectors. The `hide_language_from_user_id` range applies to authenticated accounts; signed-out visitors are treated as inside the configured restriction range so signing out cannot bypass it. Only authenticated accounts below the threshold retain those languages. A blocked selection falls back to an available site default (then English, then another enabled language), preserving query and hash.

Uploaded branding URLs resolve from the site root. Older language-prefixed upload requests redirect to `/uploads/...`; missing uploads return 404 instead of the SPA. Upload files must remain in the running server's `uploads` directory when moving an executable. The development server proxies `/uploads` to the backend.

Verification: `src/i18n/__tests__/localized-urls.test.ts`, `src/hooks/__tests__/interface-language.test.tsx`, and `artifacts/wallet-qa/language-urls.mjs`. The browser checks cover default-language changes, direct links, reload, history, login return, query/hash preservation and wallet subscription dialogs.
