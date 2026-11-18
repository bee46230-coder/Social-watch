# Cloudflare deployment notes

This repository is not yet production deployable. Before deployment:
1. Create a Cloudflare Worker for the API and set APP_ORIGIN to the exact HTTPS frontend origin.
2. Create a private D1 database and apply migrations/0001_initial.sql.
3. Add the D1 binding as DB in the Worker configuration.
4. Implement and test authentication, authorization, consent checks, rate limiting, and audit logging before enabling data routes.
5. Create a private R2 bucket and add validated, short-lived upload handling before accepting evidence.
6. Add Stripe secrets only through Cloudflare Worker secrets. Never place secrets in GitHub files.
7. Keep payment checkout disabled until webhook signature verification, idempotency, trial terms, cancellation and entitlement tests pass.

The current Worker exposes only a health response and a provider-capability placeholder. It intentionally does not accept user data, credentials, evidence uploads, or payments.
