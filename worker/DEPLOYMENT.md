# Cloudflare deployment notes

The frontend and API are separate deployments. Keep the existing frontend Worker/site running.

## API Worker configuration

The API configuration is `worker/wrangler.jsonc`. It defines:
- Worker name: `social-watch-api`
- D1 binding: `DB`
- D1 database: `social-watch-db`
- Frontend CORS origin: `https://social-watch.bee46230.workers.dev`

From the repository root, apply the database migration first:

```bash
npx wrangler d1 migrations apply social-watch-db --remote --config worker/wrangler.jsonc
```

Then deploy the API Worker:

```bash
npx wrangler deploy --config worker/wrangler.jsonc
```

After deployment, verify the API health endpoint at:

```
https://social-watch-api.<your-workers-subdomain>.workers.dev/api/health
```

A successful response currently reports the service as a foundation with authentication not configured. This is expected at this stage.

## Production requirements still outstanding

1. Implement and test authentication, account recovery, authorization, consent checks, rate limiting, and audit logging before enabling data routes.
2. Create a private R2 bucket and add validated, short-lived upload handling before accepting evidence.
3. Add Stripe secrets only through Cloudflare Worker secrets. Never place secrets in GitHub files.
4. Keep payment checkout disabled until webhook signature verification, idempotency, trial terms, cancellation and entitlement tests pass.

The current Worker exposes only a health response and a provider-capability placeholder. It intentionally does not accept user data, credentials, evidence uploads, or payments.
