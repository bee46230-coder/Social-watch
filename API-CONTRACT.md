# API contract — draft

Base path: /v1. All routes require an authenticated user context unless explicitly marked public. Use opaque IDs, pagination cursors, idempotency keys, schema validation, and tenant authorization on every request.

## Identity and sessions
- GET /me — current user and memberships.
- POST /auth/session — server-side OIDC authorization-code exchange.
- DELETE /auth/session — revoke current session.

## Workspaces and consent
- POST /workspaces, GET /workspaces
- POST /workspaces/{id}/invitations — creates a pending invitation; sending is a separate explicit action.
- POST /invitations/{token}/accept — invitee reviews and accepts specific scopes.
- GET /workspaces/{id}/consents
- DELETE /consents/{id} — revoke access and invalidate future sharing.

## Connections and observations
- GET /integrations — provider capabilities and approval status.
- POST /integrations/{provider}/oauth/start
- GET /integrations/{provider}/oauth/callback
- GET /connections, DELETE /connections/{id}
- POST /connections/{id}/sync — enqueue only permitted API sync.
- GET /observations, POST /observations

## Evidence, analysis and alerts
- GET /evidence
- POST /evidence/upload-url — short-lived signed URL, strict type/size allowlist.
- POST /evidence/{id}/complete — validate object and compute hash.
- DELETE /evidence/{id}
- POST /analysis/summaries — summarize authorized records with source references and uncertainty.
- GET /alerts, POST /alerts, PATCH /alerts/{id}

## Reports and billing
- POST /reports, GET /reports/{id}
- POST /billing/checkout-session — server-side Stripe session using a server allowlist.
- POST /webhooks/stripe — verify signature and process idempotently.
- GET /billing/subscription

## Security invariants
- Check workspace membership and consent scope on every read and write.
- Revocation immediately blocks future access; queued jobs re-check authorization.
- Encrypt provider tokens using managed key encryption; never log tokens or evidence contents.
- Rate-limit authentication, invitations, sync, uploads and analysis.
- Record audit events for consent changes, exports, evidence access, connection lifecycle and deletion.
