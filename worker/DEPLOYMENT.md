# Social Watch deployment

The frontend and API are separate Cloudflare Workers. The public frontend is served from `https://www.socialwatch.net`; the API is served from `https://social-watch-api.bee46230.workers.dev`. The API's `APP_ORIGIN` must match the public frontend origin (currently `https://www.socialwatch.net`) so credentialed CORS and browser sign-in work. The sitemap and AdSense property use the `www` hostname.

## 1. Apply database migrations

From the repository root, with the correct Cloudflare account selected:

```bash
npx wrangler d1 migrations apply social-watch-db --remote --config worker/wrangler.jsonc
```

This applies the initial workspace schema, Stripe webhook ledger, and passwordless-auth/session tables.

## 2. Configure passwordless email sign-in

Social Watch supports one-time email codes using Resend. Configure these Worker secrets/vars; never put the API key in GitHub:

```bash
npx wrangler secret put RESEND_API_KEY --config worker/wrangler.jsonc
npx wrangler secret put AUTH_FROM_EMAIL --config worker/wrangler.jsonc
```

Use a sender address on a domain verified with Resend, for example `Social Watch <login@your-verified-domain.com>`. The account email supplied by the owner is the sign-in destination, not a verified sending domain. The frontend currently pre-fills `bee46230@gmail.com`; users may change it.

The API uses six-digit codes, a ten-minute expiry, five verification attempts, a one-minute resend cooldown, hashed code storage, opaque hashed server sessions, and HttpOnly Secure cookies. Verify cross-origin cookie behavior in the target mobile browsers before public launch.

## 3. Deploy the API

```bash
npx wrangler deploy --config worker/wrangler.jsonc
```

The API enforces the configured `APP_ORIGIN` for browser POST requests and credentialed CORS. Keep that value aligned with the deployed frontend origin.

## Created Stripe catalog (live mode)

The approved NIGHTHAWK account now has:
- Product `prod_VhBXwRfch767rD` — Social Watch Premium
- Monthly USD 25.99 recurring Price `price_1UfnAJ6V7DohW13jQD32IdFm`
- Tax behavior `exclusive`; product tax code `txcd_10103000` (SaaS — personal use).

The Price ID is stored as a non-secret Worker variable. `BILLING_ENABLED` is deliberately set to `false`. The Stripe account currently has no active tax registrations, so do not enable Checkout yet. After the business confirms where it is registered, record those existing registrations in Stripe, verify Stripe Tax in an appropriate test environment, review the checkout disclosures, and obtain explicit owner approval before setting `BILLING_ENABLED=true`. The API route will then request Stripe automatic tax. No customer has been charged by creating this catalog.

## 4. Optional Stripe configuration

Checkout and the Customer Portal are implemented as server-side routes, but remain unavailable until a product Price and secrets are configured. Do not enable live payments until test-mode end-to-end checks and legal/business launch gates are complete.

```bash
npx wrangler secret put STRIPE_SECRET_KEY --config worker/wrangler.jsonc
npx wrangler secret put STRIPE_WEBHOOK_SECRET --config worker/wrangler.jsonc
```

Set `STRIPE_PRICE_ID` as a Worker variable only after creating the intended recurring USD 25.99 monthly Price in the approved Stripe account. The code requests a three-day trial and derives the Stripe subscription metadata user ID from the authenticated session. Configure the webhook endpoint:

`https://social-watch-api.bee46230.workers.dev/api/stripe/webhook`

Subscribe to:
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`
- `invoice.paid`

Checkout route: `POST /api/billing/checkout`. Portal route: `POST /api/billing/portal`. Subscription status: `GET /api/billing/subscription`. All require a valid Social Watch session.

## 5. Verify

```bash
curl -i https://social-watch-api.bee46230.workers.dev/api/health
```

Test email delivery and sign-in in a real browser. Test Stripe in test mode with a test Price and test webhook secret before considering live mode.

## Current feature boundaries

- Email-code sign-in, session lookup/logout, default personal workspace creation, workspace listing, private manual reminders, subscription status, server-side Checkout/Portal routes, and signed/idempotent Stripe webhook processing are implemented in source.
- Account connections are implemented via direct TikTok, YouTube/Google, Meta Facebook/Instagram, and LinkedIn OAuth (free) and Pipedream Connect (development/testing only — production is a paid plan Social Watch does not use), each requiring the account owner's explicit authorization. TikTok production approval/keys must be verified by the owner before production connections are claimed. No direct Meta/X/LinkedIn/Reddit approval is configured.
- YouTube (free): owner creates a Google Cloud project, enables YouTube Data API v3, configures the OAuth consent screen (`youtube.readonly`; test users while in Testing, verification for general public), creates a Web OAuth client with redirect URI `https://www.socialwatch.net/api/connections/youtube/callback`, sets `GOOGLE_CLIENT_ID` in `worker/wrangler.jsonc` vars and `GOOGLE_CLIENT_SECRET` via `npx wrangler secret put GOOGLE_CLIENT_SECRET --config worker/wrangler.jsonc` (never commit the secret). Apply D1 migrations (`0007` adds `social_connections.metadata_json`), deploy, and confirm `/api/health` shows `youtube_configured: true`.
- Meta (free): owner creates a Meta app at developers.facebook.com, adds Facebook Login with redirect `https://www.socialwatch.net/api/connections/meta/callback`, adds app-role testers (Instagram Business/Creator linked to a managed Page), sets `META_APP_ID` in `worker/wrangler.jsonc` and `META_APP_SECRET` as a Worker secret, deploys, verifies `/api/health` `meta_configured: true`, and completes business verification + App Review before general users can grant advanced permissions (`pages_*`, `instagram_*`).
- LinkedIn (free): owner creates a LinkedIn developer app at linkedin.com/developers, requests the Sign In with LinkedIn using OpenID Connect product (`openid profile email` only), adds redirect URI `https://www.socialwatch.net/api/connections/linkedin/callback`, sets `LINKEDIN_CLIENT_ID` in `worker/wrangler.jsonc` and `LINKEDIN_CLIENT_SECRET` as a Worker secret, deploys, and verifies `/api/health` `linkedin_configured: true`.
- Frontend pages are embedded in `src/index.ts` from `public/`; run `npm run build:pages` and `npm run check` after editing `public/`, before `wrangler deploy --config wrangler.jsonc`, or deployed pages will be stale.
- Manual reminders are not automatic social monitoring or push/email notifications.
- Evidence upload/storage, consent invitation/accept/revoke workflows, account export/deletion, MFA/passkeys, and subscription entitlement enforcement are not complete.
- A source-code commit is not a deployment. Confirm the migration and deployment commands succeed in the owner's Cloudflare account.
- Legal terms, privacy policy, retention rules, tax handling, refunds, customer support, and security review must be completed before public sales.
