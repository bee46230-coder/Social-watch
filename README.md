# SOCIAL WATCH

Consent-first social activity awareness and relationship transparency.

> **Status: foundation / preview. Not production-ready.** No social platform is connected, no private account data is collected, and no payment is processed yet.

## Product principles
- Public information only where platform terms and approved APIs permit it.
- Private account connections only through the account owner's official OAuth authorization.
- Partner transparency is mutual, scope-specific, visible, and revocable.
- Evidence and AI interpretation remain separate. Every observation needs provenance.
- No covert surveillance, private-message scraping, credential/session theft, location tracking, privacy bypass, or cheating/guilt scores.

## Local preview
Serve the repository root:
```bash
python3 -m http.server 8000
```
Open http://localhost:8000. The PWA service worker works on localhost or HTTPS.

## Planned production stack
- Web/PWA: TypeScript frontend, responsive mobile-first UI.
- API: Cloudflare Workers with strict request validation and per-user authorization.
- Database: Cloudflare D1 with migrations and tenant-scoped access checks.
- Evidence: private Cloudflare R2 bucket, short-lived signed URLs, file validation and retention.
- Jobs: Cloudflare Queues for permitted provider sync and webhook work.
- Billing: Stripe Checkout + verified webhooks. Proposed Premium price: $25.99/month after a clearly disclosed 3-day trial.
- Android: installable PWA first; native package can follow after product and security validation.

## Launch requirements
1. Authentication, account recovery, MFA/passkeys, session revocation.
2. Explicit consent records and authorization checks on every workspace read/write.
3. Official provider OAuth/API approvals; no unsupported scraping.
4. Encrypted secrets, private evidence storage, audit logs, export and deletion.
5. Stripe test-mode checkout, webhook signature verification, trial/cancellation tests.
6. Privacy policy, terms, threat model, security review and platform-policy review.

See API-CONTRACT.md and SECURITY.md. Never commit API keys, passwords, access tokens, private evidence, or environment files.
