#!/usr/bin/env bash
set -euo pipefail

FRONTEND_URL="${FRONTEND_URL:-https://social-watch.bee46230.workers.dev}"
API_URL="${API_URL:-https://social-watch-api.bee46230.workers.dev}"

fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'PASS: %s\n' "$1"; }

front="$(curl --fail --silent --show-error --location "$FRONTEND_URL/")" || fail "frontend did not return HTTP 2xx"
grep -qi 'SOCIAL WATCH' <<<"$front" || fail "frontend response does not contain Social Watch title"
grep -qi 'preview' <<<"$front" || fail "frontend does not disclose preview status"
pass "frontend responds and discloses preview status"

health="$(curl --fail --silent --show-error "$API_URL/api/health")" || fail "API health endpoint failed"
grep -q '"ok":true' <<<"$health" || fail "API health response is not ok"
grep -q 'social-watch-api' <<<"$health" || fail "unexpected API service identity"
pass "API health endpoint responds"

integrations_code="$(curl --silent --output /tmp/social-watch-integrations.json --write-out '%{http_code}' "$API_URL/api/v1/integrations")"
if [[ "$integrations_code" == "200" ]]; then
  grep -q '"integrations":\[\]' /tmp/social-watch-integrations.json || fail "unexpected integration response"
  pass "integrations endpoint correctly reports no enabled providers"
elif [[ "$integrations_code" == "404" || "$integrations_code" == "501" ]]; then
  pass "integrations endpoint remains disabled (safe preview behavior)"
else
  fail "unexpected integrations HTTP status: $integrations_code"
fi

auth_code="$(curl --silent --output /tmp/social-watch-me.json --write-out '%{http_code}' "$API_URL/api/me")"
[[ "$auth_code" == "401" ]] || fail "unauthenticated /api/me should return 401, got $auth_code"
pass "private API rejects unauthenticated access"

printf '\nSmoke checks passed. These checks do NOT certify authentication, authorization, provider approval, billing, or production readiness.\n'
