# Social Watch — release gates

This project is currently a deployed preview, not a revenue-ready monitoring service. The current repository has a static PWA, a Cloudflare API foundation, a D1 schema, and explicit disabled-feature responses. A successful health check is not proof that the product is production-ready.

## Automated smoke check

Run from the repository root:

```bash
chmod +x scripts/verify-live.sh
./scripts/verify-live.sh
```

Override endpoints when testing a preview deployment:

```bash
FRONTEND_URL=https://your-preview.example API_URL=https://your-api.example ./scripts/verify-live.sh
```

The script verifies the public frontend response, API liveness, and that integrations remain disabled until approved. It intentionally does not send credentials, create accounts, or trigger payments.

## Hard launch gates — do not bypass

- [ ] Implement a maintained identity provider or secure authentication service: authorization-code flow, PKCE, verified email, recovery, MFA/passkeys, session rotation and revocation.
- [ ] Add authorization middleware to every private API route. Enforce workspace membership and exact consent scope server-side; deny by default.
- [ ] Add consent invitation/accept/revoke flows with clear scope disclosure, audit records, and immediate revocation behavior.
- [ ] Obtain official platform developer access and approval for each provider. Implement only documented APIs and the account owner's OAuth consent. Never scrape private accounts, DMs, or use collected passwords.
- [ ] Encrypt provider refresh tokens with managed encryption; redact logs; implement token rotation and disconnect/revocation.
- [ ] Add rate limits, CSRF protections where cookies are used, strict validation, abuse controls, security headers, and automated authorization tests.
- [ ] Add private evidence storage only if needed: upload allowlist, malware/content checks, size limits, short-lived signed URLs, retention/deletion and access audit.
- [ ] Add export, account deletion, consent withdrawal and data-retention jobs; test that backups and queued work honor deletion/revocation.
- [ ] Publish reviewed Terms, Privacy Policy, retention schedule, contact/support path, and an incident response procedure.
- [ ] Configure Stripe in test mode, create the approved product/price, verify webhook signatures and idempotency, test trial disclosure, renewals, failed payments, cancellation, refunds and entitlements.
- [ ] Complete security review, dependency review, accessibility checks, mobile-browser tests, backup/restore test and production smoke tests.
- [ ] Only then enable paid checkout and advertise live provider functionality.

## Money / pricing

The current UI describes Premium as a proposed $25.99/month plan with a planned three-day trial. No checkout is enabled and no customer is charged. Do not represent the price/trial as an active offer until the Stripe product, price, terms, webhook handling and cancellation path are configured and tested.

## Owner-only inputs that cannot be safely invented

Provider developer credentials and app approvals, the legal business identity and support contact, final privacy/retention terms, and the Stripe account/approved commercial terms must come from the owner. Never paste secrets into source files or chat; configure them as platform secrets.
