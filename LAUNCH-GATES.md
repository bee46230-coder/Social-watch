# Social Watch — release gates

## Implemented in source

- Static responsive PWA interface.
- Cloudflare Worker API with D1 schema.
- Passwordless email-code sign-in using Resend, hashed one-time codes, expiry/attempt limits, and hashed server sessions.
- Personal workspace bootstrap and workspace listing.
- Private manual reminder create/list/delete.
- Stripe Checkout/Portal routes gated on secrets and Price configuration.
- Direct TikTok, YouTube/Google, Meta Facebook/Instagram, and LinkedIn OAuth (start/callback/accounts/disconnect/revoke, free) with workspace UI; Pipedream Connect (apps/link/accounts/disconnect) for development/testing only.
- Privacy export/revoke/account-deletion routes revoking Pipedream + TikTok + YouTube + Meta + LinkedIn connections.
- Clean canonical URLs with .html→clean and http→https redirects, security headers, favicon, and embedded-page generation from `public/` (`npm run build:pages`, verified by `npm run check`).
- Signed, timestamp-limited, idempotent Stripe webhook processing.
- Same-origin browser POST enforcement and credentialed CORS.

## Not yet production-ready

- [x] Apply all D1 migrations to the remote database; verify auth tables aligned with worker queries (including corrective migration 0005).
- [x] Resend sender and API key are configured; live same-origin sign-in-code request returned HTTP 200 (provider accepted the request).\n- [ ] Confirm actual inbox delivery and complete the sign-in/code/cookie test in Android/mobile browsers.
- [ ] Add robust IP/device rate limiting, MFA/passkeys, account recovery, session management UI, and security testing.
- [ ] Finish consent invitation, accept, scope review, revoke, and audit workflows.
- [ ] **YouTube/Google free setup (owner):** Google Cloud project, enable YouTube Data API v3, OAuth consent screen (External, `youtube.readonly`, test users first, verification for general public), Web OAuth client with redirect `https://www.socialwatch.net/api/connections/youtube/callback`, `GOOGLE_CLIENT_ID` var + `GOOGLE_CLIENT_SECRET` Worker secret, apply migrations, deploy, verify `youtube_configured: true`. Pipedream production is a paid plan ($150/mo) — intentionally not used; Pipedream stays development/testing only.
- [ ] **TikTok production verification (owner):** confirm in the TikTok developer portal that the Social Watch app is approved for production (not sandbox/test users only), that Login Kit scopes in use (`user.info.basic` by default) are approved, and that production client key/secret are the ones in Cloudflare secrets; confirm redirect URI `https://www.socialwatch.net/api/connections/tiktok/callback`, privacy/terms URLs, and domain verification. Submit/complete app review with a demo video if not already approved.
- [ ] **Meta free setup (owner):** create Meta app + Facebook Login, redirect `https://www.socialwatch.net/api/connections/meta/callback`, app-role testers (Instagram Business/Creator linked to a managed Page), set `META_APP_ID`/`META_APP_SECRET`, test connect/disconnect; then business verification + App Review for advanced permissions/general users.
- [ ] **LinkedIn free setup (owner):** create LinkedIn developer app, request Sign In with LinkedIn using OpenID Connect (`openid profile email` only), redirect `https://www.socialwatch.net/api/connections/linkedin/callback`, set `LINKEDIN_CLIENT_ID`/`LINKEDIN_CLIENT_SECRET`, test connect/disconnect. Community Management APIs still need registered legal organization + Page super-admin verification + review.
- [ ] Obtain direct-provider approvals before claiming them: Meta App Review (above), X (developer terms + paid API credits — spend approval required), YouTube/Google verification for general users (free setup above), restricted API key, quota/audit if needed), LinkedIn (registered legal organization + Page super-admin verification + Community Management review), Reddit (written commercial-use permission/contract). No scraping or password collection.
- [ ] Move TikTok token encryption to managed key encryption and implement token rotation (AES-GCM encryption at rest and disconnect/revoke are implemented).
- [ ] Add secure evidence storage only if required, plus export and account deletion.
- [ ] Add subscription entitlement checks before treating Premium as active.
- [ ] Create Stripe test Price, configure test secrets, and pass full lifecycle tests. Live checkout remains off until separately approved.
- [ ] Publish reviewed Terms, Privacy Policy, retention schedule, support contact, refund/cancellation terms, tax handling, and incident response.
- [ ] Complete accessibility, mobile-browser, dependency, penetration, backup/restore, and production smoke tests.
- [x] Verify live frontend, API health (HTTP 200), database connectivity, email-auth configuration, and same-origin CORS preflight (HTTP 204).\n- [ ] Verify the final deployed versions and complete browser session tests.

## Provider and product truth (2026-12-11)

Social Watch is a consent-first social analytics site. Account connections are implemented via Pipedream Connect (platforms in the Pipedream catalog, authorized through provider OAuth, tokens held by Pipedream) and direct TikTok OAuth (encrypted tokens in D1, revoke on disconnect). Live health reported integrations enabled and TikTok configured, with Pipedream still in the **development** environment. No direct Meta, X, LinkedIn, YouTube, or Reddit approval is claimed; catalog availability is not direct approval. Connecting an account does not by itself enable automated monitoring or alerts. Manual reminders are not monitoring and do not send notifications.

## Owner inputs

A verified email-sending domain, provider developer approvals/credentials, Stripe Price and secrets, legal business/support details, and final legal policies must be supplied/configured by the owner. Never commit secrets.
