# SOCIAL WATCH

Consent-first social activity awareness and relationship transparency.

> **Status: deployed-preview codebase; production activation still requires configuration, testing, and owner-controlled approvals.** The repository includes a responsive PWA, Cloudflare Workers API, D1 migrations, passwordless email sign-in, private personal workspaces/reminders, and Stripe subscription route foundations. No social account is currently connected and no social activity is monitored.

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
- Stripe Checkout and Customer Portal routes gated on Worker secrets and an existing Stripe Price.
- Signature-verified, timestamp-limited, idempotent Stripe subscription webhook.
- D1 schema migrations and a one-command Cloudflare deployment script.

Manual reminders are not automated social alerts. No provider integration is enabled and the app does not read any social account.

## Provider approval preparation

See [docs/PROVIDER-APPROVAL-PACK.md](docs/PROVIDER-APPROVAL-PACK.md) for the provider-by-provider access plan, truthful application descriptions, current API limitations, and owner-only approval steps. No provider access has been approved or configured yet.

## Configure and deploy

See [worker/DEPLOYMENT.md](worker/DEPLOYMENT.md). With Node.js, Wrangler, and access to the correct Cloudflare account:

```bash
bash scripts/deploy-social-watch.sh
```

The script asks for a verified Resend sender and API key, applies D1 migrations, configures email auth, and deploys API and frontend Workers. Stripe setup is optional and must use test mode until all payment checks and approvals pass.

## Free access and planned monetization

Social Watch is intended to be free for all users; core access will not require a subscription or payment. Planned revenue sources are clearly labeled advertising, relevant affiliate/referral commissions, and disclosed sponsorships. These revenue integrations are not active yet and require partner approval, privacy review, and applicable legal/tax checks. Revenue is not guaranteed and depends on actual traffic, partner terms, and engagement. Do not sell private account data or personal research. Stripe checkout is not part of the free launch; previously created Stripe products should remain inactive unless the owner later approves a separate paid offering.

## Production launch requirements

1. Verify email delivery and cross-origin session-cookie behavior in supported mobile browsers; add robust IP/device rate limiting and MFA/passkeys.
2. Implement consent invitations, acceptance, scope-specific revocation, audit review, export, and deletion.
3. Obtain official social platform developer access and approvals; implement documented OAuth scopes only.
4. Encrypt provider refresh tokens with managed key encryption and implement rotation/disconnect.
5. Complete private evidence storage only if needed, with validation, access controls, retention and deletion.
6. Configure Stripe in test mode; test trial, checkout, renewals, failed payments, cancellation, portal, duplicate/out-of-order webhooks, and entitlements.
7. Publish reviewed Privacy Policy, Terms, retention schedule, support/refund/cancellation details, tax handling, and incident response.
8. Complete security, dependency, accessibility, backup/restore, and mobile-browser testing before public launch.

Never commit API keys, passwords, access tokens, private evidence, or environment files.
