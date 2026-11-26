# Social Watch — release gates

## Implemented in source

- Static responsive PWA interface.
- Cloudflare Worker API with D1 schema.
- Passwordless email-code sign-in using Resend, hashed one-time codes, expiry/attempt limits, and hashed server sessions.
- Personal workspace bootstrap and workspace listing.
- Private manual reminder create/list/delete.
- Stripe Checkout/Portal routes gated on secrets and Price configuration.
- Signed, timestamp-limited, idempotent Stripe webhook processing.
- Same-origin browser POST enforcement and credentialed CORS.

## Not yet production-ready

- [x] Apply all D1 migrations to the remote database; verify auth tables aligned with worker queries (including corrective migration 0005).
- [x] Resend sender and API key are configured; live same-origin sign-in-code request returned HTTP 200 (provider accepted the request).\n- [ ] Confirm actual inbox delivery and complete the sign-in/code/cookie test in Android/mobile browsers.
- [ ] Add robust IP/device rate limiting, MFA/passkeys, account recovery, session management UI, and security testing.
- [ ] Finish consent invitation, accept, scope review, revoke, and audit workflows.
- [ ] Obtain official social-platform API approvals and implement each provider's documented OAuth flow. No scraping or password collection.
- [ ] Encrypt provider refresh tokens with managed encryption and implement token rotation/disconnect.
- [ ] Add secure evidence storage only if required, plus export and account deletion.
- [ ] Add subscription entitlement checks before treating Premium as active.
- [ ] Create Stripe test Price, configure test secrets, and pass full lifecycle tests. Live checkout remains off until separately approved.
- [ ] Publish reviewed Terms, Privacy Policy, retention schedule, support contact, refund/cancellation terms, tax handling, and incident response.
- [ ] Complete accessibility, mobile-browser, dependency, penetration, backup/restore, and production smoke tests.
- [x] Verify live frontend, API health (HTTP 200), database connectivity, email-auth configuration, and same-origin CORS preflight (HTTP 204).\n- [ ] Verify the final deployed versions and complete browser session tests.

## Provider and product truth

Social Watch does not currently connect to Facebook, Instagram, X, LinkedIn, or other social providers. Manual reminders are not monitoring, do not inspect social accounts, and do not send notifications. The app must not imply otherwise.

## Owner inputs

A verified email-sending domain, provider developer approvals/credentials, Stripe Price and secrets, legal business/support details, and final legal policies must be supplied/configured by the owner. Never commit secrets.
