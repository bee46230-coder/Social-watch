# Stripe setup

Social Watch has server-side subscription endpoints and a signed webhook receiver. They are intentionally gated by Worker configuration.

## Required configuration

- `STRIPE_SECRET_KEY`: Stripe API secret, stored as a Cloudflare Worker secret.
- `STRIPE_PRICE_ID`: recurring monthly Price ID for USD 25.99, set only after the product/Price is created.
- `STRIPE_WEBHOOK_SECRET`: signing secret for the webhook endpoint, stored as a Cloudflare Worker secret.

Checkout is subscription-mode, asks Stripe for a three-day trial, and places the authenticated Social Watch user ID in server-generated subscription metadata. The browser cannot choose the customer/user metadata. The portal session is created only for the signed-in user's own stored Stripe customer.

## Webhook

Endpoint: `POST /api/stripe/webhook`

The receiver verifies the HMAC signature over the raw request body, rejects timestamps older than five minutes, records event IDs for idempotency, and handles subscription created/updated/deleted plus invoice payment failed/paid.

Configure the Stripe endpoint with those five event types. Use test mode first. Never put Stripe secrets in frontend code, GitHub, or chat.

## Not activated

No product, recurring Price, Checkout Session, webhook endpoint, or customer charge is created merely by committing this code. Live customer checkout must not be enabled until test-mode flows, legal disclosures, cancellation/refund handling, tax obligations, and owner approval are complete.
