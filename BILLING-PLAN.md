# Social Watch billing implementation plan

Status: architecture selected; implementation and activation are still pending.

## Approved offer

- Product: Social Watch subscription
- Customer type: direct-to-customer SaaS (not a marketplace)
- Sales channel: web
- Price: USD 25.99 per month
- Trial: 3 days, with a payment method collected at signup
- Checkout: Stripe-hosted Checkout, subscription mode, redirect flow
- Subscription management: Stripe Customer Portal
- Revenue recovery: Stripe Smart Retries and automated failed-payment recovery
- Stripe account selected by the owner: NIGHTHAWK (live account context)
- Safety: do not create live charges or enable production checkout until the owner separately approves activation and all launch gates pass.

## Required implementation

1. Create the Social Watch product and recurring USD 25.99 monthly Price in the selected Stripe account. Store the resulting Price ID as a Cloudflare Worker secret/variable; never commit API keys or webhook secrets.
2. Add an authenticated server-side endpoint to create Checkout Sessions. The endpoint must derive the user identity from a verified server-side session, never from a client-supplied user ID. Use subscription mode, the approved Price ID, a 3-day trial, and explicit success/cancel URLs on the canonical app origin.
3. Create Customer Portal sessions only for the authenticated user's own Stripe customer record.
4. Verify Stripe webhook signatures against the raw request body and signing secret. Reject invalid signatures and stale timestamps.
5. Make webhook processing idempotent using a unique Stripe event ID. Handle at least checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.paid, and invoice.payment_failed.
6. Persist Stripe customer/subscription IDs and subscription status in D1. Grant paid/trial access only from verified Stripe state; revoke or restrict access when the subscription becomes unpaid, canceled, or otherwise ineligible.
7. Add tests for duplicate/out-of-order webhooks, trial expiry, failed renewal, cancellation, ownership isolation, and invalid signatures.

## Current repository constraints

The API Worker currently exposes only a health endpoint and an integrations placeholder. Authentication and account/session management are not implemented. The D1 schema has a subscriptions table, but no complete billing routes or webhook event ledger. Therefore, checkout and portal routes must remain unavailable until a real authentication layer and the webhook implementation are in place.

The selected Stripe account is live. No API key, product, Price, Checkout Session, webhook endpoint, or customer charge has been created by this planning step. Never place secrets in source control. Configure secrets only through the Cloudflare Worker secret mechanism after the implementation has been reviewed.

## Remaining owner-controlled launch items

- Choose and configure the production authentication provider and verified app origin.
- Confirm the business's sales-tax obligations and configure Stripe Tax if applicable.
- Supply approved support contact, privacy policy, terms, cancellation/refund policy, and data retention/deletion policy.
- Review the final checkout copy and trial disclosure.
- Give separate explicit approval before enabling live customer checkout or charging customers.
