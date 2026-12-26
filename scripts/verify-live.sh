#!/usr/bin/env bash
set -euo pipefail

FRONTEND_URL="${FRONTEND_URL:-https://www.socialwatch.net}"
API_URL="${API_URL:-https://social-watch-api.bee46230.workers.dev}"

fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'PASS: %s\n' "$1"; }

front="$(curl --fail --silent --show-error --location "$FRONTEND_URL/")" || fail "frontend did not return HTTP 2xx"
grep -qi 'SOCIAL WATCH' <<<"$front" || fail "frontend response does not contain Social Watch title"
grep -qi 'social analytics' <<<"$front" || fail "frontend does not describe Social Watch as a social analytics site"
if grep -qi 'workspace preview\|product preview\|early-access preview' <<<"$front"; then fail "frontend still contains preview wording"; fi
pass "frontend responds as a social analytics site with no preview wording"

health="$(curl --fail --silent --show-error "$API_URL/api/health")" || fail "API health endpoint failed"
grep -q '"ok":true' <<<"$health" || fail "API health response is not ok"
grep -q 'social-watch-api' <<<"$health" || fail "unexpected API service identity"
grep -q '"status":"ok"' <<<"$health" || fail "API health status is not ok"
grep -q '"health_schema":2' <<<"$health" || fail "API health schema is not v2"
grep -q '"provider_pending"' <<<"$health" || fail "health does not honestly report pending providers"
pass "API health endpoint responds (schema v2, status ok)"

grep -q '"social_integrations_enabled":true' <<<"$health" || fail "health does not report social integrations enabled"
grep -q '"tiktok_configured":true' <<<"$health" || fail "health does not report TikTok configured"
grep -q '"linkedin_configured":' <<<"$health" || fail "health does not report LinkedIn configured status"
pass "health reports Pipedream integrations enabled and TikTok configured (check pipedream_environment separately; production requires \"production\")"

auth_code="$(curl --silent --output /tmp/social-watch-me.json --write-out '%{http_code}' "$API_URL/api/me")"
[[ "$auth_code" == "401" ]] || fail "unauthenticated /api/me should return 401, got $auth_code"
pass "private API rejects unauthenticated access"

printf '\nSmoke checks passed. These checks do NOT certify authentication, authorization, provider approval, billing, or production readiness.\n'
