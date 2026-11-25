# Cloudflare deployment notes

The frontend and API are separate deployments. Keep the existing frontend Worker/site running.

## Existing resources

- Frontend Worker: `social-watch`
- Frontend URL: `https://social-watch.bee46230.workers.dev`
- API Worker: `social-watch-api`
- D1 database: `social-watch-db`
- D1 binding: `DB`
- Frontend CORS origin: `https://social-watch.bee46230.workers.dev`

The API configuration is `worker/wrangler.jsonc`. Its initial schema is `worker/migrations/0001_initial.sql`.

## Automated API deployment

The repository now contains `.github/workflows/deploy-api.yml`. After this branch is merged to `main`, configure these GitHub repository settings:

**Actions secrets**
- `CLOUDFLARE_API_TOKEN`: a narrowly scoped Cloudflare API token with permission to edit Workers scripts and D1 databases for this account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker and D1 database.

**Actions variable**
- `SOCIAL_WATCH_API_URL`: the full API origin, for example `https://social-watch-api.<your-workers-subdomain>.workers.dev`.

Then open GitHub → Actions → Deploy Social Watch API → Run workflow. The workflow applies the remote D1 migration, deploys the API Worker, and checks `/api/health`. Do not paste API tokens into chat, source files, or commit history.

## Manual deployment alternative

From the repository root:

```bash
npx wrangler d1 migrations apply social-watch-db --remote --config worker/wrangler.jsonc
npx wrangler deploy --config worker/wrangler.jsonc
```

Then request `https://social-watch-api.<your-workers-subdomain>.workers.dev/api/health`.

## Production requirements still outstanding

The current API is intentionally a foundation only. It has no customer authentication and does not accept user data, evidence uploads, or payments. Do not advertise it as a live monitoring service.

1. Select and configure a customer identity provider; implement verified sign-in, recovery, session revocation, and MFA/passkeys.
2. Implement per-user and per-workspace authorization, explicit consent grants, revocation checks, rate limits, and audit logs.
3. Create a private R2 bucket and implement validated uploads, short-lived access, retention, export, and deletion.
4. Obtain official provider API approvals and implement account-owner OAuth only for approved scopes. No scraping or credential collection.
5. Implement Stripe Checkout in a separate test sandbox, server-side price allowlisting, verified/idempotent webhooks, entitlement changes, trial disclosures, and cancellation.
6. Complete privacy policy, terms, threat model, security review, accessibility, and end-to-end tests before public paid launch.

Never use or connect the separate NIGHTHAWK live Stripe account for Social Watch. Do not enable live charges until Social Watch has its own approved payment configuration and the complete payment lifecycle has been tested.
