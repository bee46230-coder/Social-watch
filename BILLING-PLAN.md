# Social Watch billing plan

## Approved intended offer

- USD 25.99 per month
- Three-day trial
- Stripe-hosted Checkout in subscription mode
- Customer Portal for customer-managed billing
- Direct-to-customer SaaS; no marketplace/Connect

## Tax decision

Use Stripe Tax as the tax engine. Display the subscription price as **$25.99/month before applicable tax** (tax-exclusive); any legally applicable tax is added at checkout and shown before the customer pays. Do not hardcode a tax rate or guess a product tax code.

Do not enable Checkout automatic tax or create Stripe tax registrations until the business head-office address and jurisdictions where the business is actually registered to collect tax are confirmed. A Stripe registration record only tells Stripe where the business is already registered; it does not register the business with a tax authority. Once registrations are confirmed, configure the appropriate product tax code and active Stripe Tax registrations, then enable automatic tax and verify it in a test environment.

## Code status

The API source now contains authenticated server-side Checkout and Customer Portal routes. Checkout requires `STRIPE_SECRET_KEY` and `STRIPE_PRICE_ID`; portal requires `STRIPE_SECRET_KEY` and an existing Stripe customer on the signed-in user's subscription row. Checkout sets a three-day trial and server-controlled `metadata.user_id`. The webhook validates signatures and processes subscription and invoice lifecycle events idempotently.

## Still required

1. Create the product and recurring monthly Price in the selected Stripe account and configure its Price ID in Cloudflare.
2. Configure Stripe test-mode API and webhook secrets.
3. Run test-mode checkout, trial, invoice failure/recovery, cancellation, portal, duplicate webhook, and ownership tests.
4. Confirm subscription entitlements are enforced for paid features. Current manual reminders do not require a paid subscription.
5. Complete tax, terms, privacy, support, refund/cancellation, and trial disclosure requirements.
6. Obtain separate owner approval before enabling live payments or charging customers.

No product/Price or customer charge is claimed to exist.
