# Social Watch

Consent-first social analytics: connect accounts you own through authorized OAuth and keep control of your permissions.

> **Status (2026-12-11): live social analytics site; authorized account connections implemented, production provider authorization still owner-gated.** The repository includes a responsive PWA, Cloudflare Workers API, D1 migrations, passwordless email sign-in, private personal workspaces/reminders, direct TikTok and YouTube/Google OAuth (free), Pipedream Connect account connections (development/testing only; production is a paid plan Social Watch does not use), and Stripe subscription route foundations (billing disabled). Live `/api/health` reported `social_integrations_enabled: true`, `tiktok_configured: true`, and `pipedream_environment: "development"` — so Pipedream connections are not yet in the production environment, and no direct Meta/X/LinkedIn/Reddit approval is claimed. Direct YouTube OAuth is implemented in code but needs the owner's free Google Cloud OAuth client (below) before it can be used. Platforms reachable through the Pipedream catalog are authorized through Pipedream/provider OAuth; that is not a direct provider approval for Social Watch.

## Product principles

- Public information only where platform terms and approved APIs permit it.
- Private account connections only through the account owner's official OAuth authorization.
- Partner transparency is mutual, scope-specific, visible, and revocable.
- Evidence and AI interpretation remain separate. Every observation needs provenance.
- No covert surveillance, private-message scraping, credential/session theft, location tracking, privacy bypass, or cheating/guilt scores.

## Current implementation

- Mobile-first PWA with overview, activity, connections, alerts, privacy, and billing sections.
- Passwordless six-digit email code sign-in (Resend required); one-time codes are hashed, expire after ten minutes, and have attempt/resend limits.
- Hashed server-side sessions in D1 and HttpOnly Secure cookies.
- Default personal workspace creation and private manual reminder CRUD.
- Pipedream Connect integration (`/api/connections/pipedream/apps|link|accounts`, disconnect) for platforms available in the Pipedream catalog, authorized by each account owner through provider OAuth; tokens for those connections are held by Pipedream.
- Direct TikTok OAuth (`/api/connections/tiktok/start|callback|accounts`, disconnect/revoke) with AES-GCM-encrypted token storage in D1 and a Connect TikTok UI in the workspace.
- Direct YouTube/Google OAuth (`/api/connections/youtube/start|callback|accounts`, disconnect/revoke) with `youtube.readonly` scope, AES-GCM-encrypted token storage in D1, channel name/ID/subscriber/video/view stats, and a Connect YouTube UI. Free: no paid plan; needs the owner's Google Cloud OAuth client (see provider pack).
- Direct Meta (Facebook + Instagram) OAuth (`/api/connections/meta/start|callback|accounts`, disconnect/revoke) with read-only scopes, AES-GCM-encrypted token storage in D1, Page + linked Instagram Business/Creator snapshot, and a Connect Facebook / Instagram UI. Free; advanced permissions need Meta App Review for general users (below).
- Direct LinkedIn OAuth (`/api/connections/linkedin/start|callback|accounts`, disconnect/revoke) with basic `openid profile email` scopes, AES-GCM-encrypted token storage in D1, name/email profile snapshot, and a Connect LinkedIn UI. Free; needs the owner's LinkedIn developer app (below).
- Privacy export/revoke/account-deletion routes that revoke Pipedream, TikTok, YouTube, Meta, and LinkedIn connections.
- Stripe Checkout and Customer Portal routes gated on Worker secrets and an existing Stripe Price.
- Signature-verified, timestamp-limited, idempotent Stripe subscription webhook.
- D1 schema migrations and a one-command Cloudflare deployment script.

Manual reminders are not automated social alerts. Connecting an account does not by itself enable automated monitoring or alerts, and Social Watch only accesses data covered by the permissions the account owner approves.

## Provider approval preparation

See [docs/PROVIDER-APPROVAL-PACK.md](docs/PROVIDER-APPROVAL-PACK.md) for the provider-by-provider status, truthful application descriptions, current API limitations, and exact owner-only authorization steps. TikTok OAuth is implemented and configured; YouTube OAuth is implemented and needs the owner's free Google Cloud setup. Pipedream stays in development/testing because production requires a paid plan. Remaining blockers: Google Cloud OAuth client + consent-screen verification for general users, TikTok production app review/keys verification, and direct-provider approvals (Meta, X, LinkedIn, Reddit), none of which are claimed as granted.

## Configure and deploy

See [worker/DEPLOYMENT.md](worker/DEPLOYMENT.md). The frontend Worker serves pages embedded in `src/index.ts`, generated from `public/` — after editing anything in `public/`, run `npm run build:pages` (or `npm run build`) and `npm run check` before deploying, or the deployed pages will not change. With Node.js, Wrangler, and access to the correct Cloudflare account:

```bash
bash scripts/deploy-social-watch.sh
```

The script asks for a verified Resend sender and API key, applies D1 migrations, configures email auth, and deploys API and frontend Workers. Stripe setup is optional and must use test mode until all payment checks and approvals pass.

## Free access and planned monetization

Social Watch is intended to be free for all users; core access will not require a subscription or payment. Planned revenue sources are clearly labeled advertising, relevant affiliate/referral commissions, and disclosed sponsorships. These revenue integrations are not active yet and require partner approval, privacy review, and applicable legal/tax checks. Revenue is not guaranteed and depends on actual traffic, partner terms, and engagement. Do not sell private account data or personal research. Stripe checkout is not part of the free launch; previously created Stripe products should remain inactive unless the owner later approves a separate paid offering.

## Production launch requirements

1. Verify email delivery and cross-origin session-cookie behavior in supported mobile browsers; add robust IP/device rate limiting and MFA/passkeys.
2. Implement consent invitations, acceptance, scope-specific revocation, audit review, export, and deletion.
3. Complete production provider authorization for free direct connections first: create the Google Cloud OAuth client for YouTube (below), verify TikTok production app review/keys and scopes, and obtain any direct-provider approvals (Meta, X, LinkedIn, Reddit) before claiming them; documented OAuth scopes only. Pipedream production is a paid plan — only switch if revenue covers it.
4. Move TikTok token encryption to managed key encryption and implement token rotation (disconnect/revoke is implemented).
5. Complete private evidence storage only if needed, with validation, access controls, retention and deletion.
6. Configure Stripe in test mode; test trial, checkout, renewals, failed payments, cancellation, portal, duplicate/out-of-order webhooks, and entitlements.
7. Publish reviewed Privacy Policy, Terms, retention schedule, support/refund/cancellation details, tax handling, and incident response.
8. Complete security, dependency, accessibility, backup/restore, and mobile-browser testing before public launch.

## Free YouTube/Google setup (owner, no cost)

1. In [Google Cloud Console](https://console.cloud.google.com/), create/select a project (no billing account needed for this).
2. APIs & Services → Library → enable **YouTube Data API v3**.
3. APIs & Services → OAuth consent screen: External, app name **Social Watch**, support email, homepage `https://www.socialwatch.net`, privacy `https://www.socialwatch.net/privacy`, terms `https://www.socialwatch.net/terms`; add scope `https://www.googleapis.com/auth/youtube.readonly`. While the app is in **Testing**, only listed test users (up to 100) can connect — add your own Google account first. Submit for verification before offering it to the general public.
4. APIs & Services → Credentials → Create OAuth client ID → **Web application**; authorized redirect URI exactly `https://www.socialwatch.net/api/connections/youtube/callback`.
5. Put the client ID in `worker/wrangler.jsonc` as `GOOGLE_CLIENT_ID` (client IDs are not secret), and set the client secret as a Worker secret only: `npx wrangler secret put GOOGLE_CLIENT_SECRET --config worker/wrangler.jsonc`. Never commit the secret.
6. Apply D1 migrations (adds `social_connections.metadata_json`), deploy the API Worker, then check `/api/health` shows `youtube_configured: true` and test Connect YouTube in `/app`.

## Free Meta (Facebook + Instagram) setup (owner, no cost)

1. At [Meta for Developers](https://developers.facebook.com/), create an app (type: **Business** or **Consumer** with Facebook Login; use the Social Watch name, contact email, privacy `https://www.socialwatch.net/privacy`, terms `https://www.socialwatch.net/terms`, site `https://www.socialwatch.net`).
2. Add the **Facebook Login** product (and **Instagram Graph API** if offered); under Facebook Login → Settings, add Valid OAuth Redirect URI exactly `https://www.socialwatch.net/api/connections/meta/callback`.
3. Requested scopes: `public_profile,email` (standard access) plus `pages_show_list,pages_read_engagement,instagram_basic,instagram_manage_insights` (advanced access — these need **App Review**, and usually **business verification**, before general users can grant them; app admins/developers/testers can grant them while the app is in development).
4. Add yourself (and any testers) under App Roles; Instagram must be a **Business or Creator** account linked to a Facebook Page you manage, or no Instagram account will be returned.
5. Put the App ID in `worker/wrangler.jsonc` as `META_APP_ID` (app IDs are not secret), and set the App Secret as a Worker secret only: `npx wrangler secret put META_APP_SECRET --config worker/wrangler.jsonc`. Never commit the secret.
6. Deploy the API Worker, check `/api/health` shows `meta_configured: true`, test Connect Facebook / Instagram in `/app` as an app-role user, then complete business verification + App Review (screencast showing the connect flow and how Page/Instagram data is used) and switch the app to Live for general users.

Never commit API keys, passwords, access tokens, private evidence, or environment files.

## Free LinkedIn setup (owner, no cost)

1. At [LinkedIn Developers](https://www.linkedin.com/developers/), create an app named Social Watch (privacy `https://www.socialwatch.net/privacy`).
2. Products tab → request **Sign In with LinkedIn using OpenID Connect** (basic `openid profile email` only).
3. Auth tab → add Authorized redirect URL exactly `https://www.socialwatch.net/api/connections/linkedin/callback`.
4. Put the Client ID in `LINKEDIN_CLIENT_ID` in `worker/wrangler.jsonc`; set the Client Secret only as Worker secret `LINKEDIN_CLIENT_SECRET` (never commit it).
5. Deploy, check `/api/health` shows `linkedin_configured: true`, and test Connect LinkedIn in `/app`.
