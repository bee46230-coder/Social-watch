#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "SOCIAL WATCH — secure deployment"
echo "This script deploys the API and frontend and applies D1 migrations."
echo "It does not create a Stripe product, enable live checkout, or charge anyone."
echo

if ! command -v npx >/dev/null 2>&1; then echo "Node.js/npm is required (npx was not found)." >&2; exit 1; fi
npx wrangler whoami >/dev/null

read -r -p "Verified sender address (example: Social Watch <login@your-domain.com>): " FROM_EMAIL
if [[ -z "$FROM_EMAIL" ]]; then echo "A verified sender address is required for email sign-in." >&2; exit 1; fi
read -r -s -p "Resend API key (input hidden): " RESEND_KEY; echo
if [[ -z "$RESEND_KEY" ]]; then echo "Resend API key is required." >&2; exit 1; fi

echo "Applying D1 migrations…"
npx wrangler d1 migrations apply social-watch-db --remote --config worker/wrangler.jsonc

printf '%s' "$RESEND_KEY" | npx wrangler secret put RESEND_API_KEY --config worker/wrangler.jsonc
printf '%s' "$FROM_EMAIL" | npx wrangler secret put AUTH_FROM_EMAIL --config worker/wrangler.jsonc
unset RESEND_KEY

read -r -p "Configure Stripe now? [y/N] " STRIPE_CHOICE
if [[ "$STRIPE_CHOICE" =~ ^[Yy]$ ]]; then
  echo "Use Stripe TEST-mode keys and a TEST recurring Price until the complete flow is validated."
  read -r -s -p "Stripe secret key (input hidden): " STRIPE_KEY; echo
  if [[ "$STRIPE_KEY" != sk_test_* ]]; then echo "Refusing to configure a live Stripe key. Use a test-mode key; live checkout requires a separate explicit approval." >&2; unset STRIPE_KEY; exit 1; fi
  read -r -s -p "Stripe TEST webhook signing secret (input hidden): " STRIPE_HOOK; echo
  read -r -p "Stripe recurring Price ID: " STRIPE_PRICE
  [[ -n "$STRIPE_KEY" ]] && printf '%s' "$STRIPE_KEY" | npx wrangler secret put STRIPE_SECRET_KEY --config worker/wrangler.jsonc
  [[ -n "$STRIPE_HOOK" ]] && printf '%s' "$STRIPE_HOOK" | npx wrangler secret put STRIPE_WEBHOOK_SECRET --config worker/wrangler.jsonc
  [[ -n "$STRIPE_PRICE" ]] && printf '%s' "$STRIPE_PRICE" | npx wrangler secret put STRIPE_PRICE_ID --config worker/wrangler.jsonc
  unset STRIPE_KEY STRIPE_HOOK
fi

echo "Deploying API Worker…"
npx wrangler deploy --config worker/wrangler.jsonc
echo "Deploying frontend Worker…"
npx wrangler deploy --config wrangler.jsonc
echo
echo "Deployment commands completed. Verify the live API health endpoint and test sign-in on a real device."
