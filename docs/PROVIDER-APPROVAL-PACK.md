# Social Watch — official platform access application pack

**Status (2026-12-11): implemented connections, production authorization owner-gated.** Pipedream Connect and direct TikTok OAuth are implemented and configured (live `/api/health`: `social_integrations_enabled: true`, `tiktok_configured: true`), but Pipedream is still in the **development** environment and TikTok production approval must be verified in the developer portal. No direct Meta, X, LinkedIn, YouTube, or Reddit approval is claimed. This pack remains the truthful application material for those direct approvals.
**Product:** https://www.socialwatch.net/
**Application:** https://www.socialwatch.net/app
**Public-source research page:** https://www.socialwatch.net/investigations
**Privacy policy:** https://www.socialwatch.net/privacy
**Terms:** https://www.socialwatch.net/terms
**Contact currently published by the site:** bee46230@gmail.com

This pack is written to describe the product honestly and request only access that is actually needed. It is not a legal opinion or a representation that a platform has approved the use case.

## 1. Product description for provider forms

Social Watch is a consent-first social analytics web application for user-authorized social-account information and organizing public-source research. A user may enter two public profile identifiers and use external search engines to locate publicly visible posts, replies, mentions, comments, or tags. The user reviews the original source links and records observations in a temporary evidence timeline. Social Watch must distinguish observed facts from interpretation and must not characterize an interaction as proof of a personal relationship, intent, or wrongdoing.

Account connections are implemented through Pipedream Connect (platforms in the Pipedream catalog) and direct TikTok OAuth, each limited to the connected account owner's own data after a clear OAuth consent flow and only within approved permissions. The public-source research page is educational guidance. Social Watch does not scrape platform pages, log in with user passwords, or automatically monitor other people, and it will not access private messages, private accounts, hidden profiles, contact lists, or non-public data.

Users will see the provider name and source link for every returned item. Social Watch will honor API rate limits, attribution/display rules, retention limits, deletion requirements, and revocation. No provider data will be used to train AI models. No direct-provider integration will be claimed or enabled until the relevant permission, credentials, and compliance checks are complete; Pipedream catalog availability is not a direct provider approval.

## 2. Short use-case statement

"Help users organize and review publicly available social-media interactions from provider-authorized sources, with direct links to original content, transparent provenance, and privacy safeguards. The product does not access private messages or private accounts and does not infer or score romantic relationships."

## 3. Provider-by-provider plan

### Implemented today vs. remaining authorization

| Provider | Implemented in code | Production authorization status / remaining owner step |
|---|---|---|
| Pipedream Connect (catalog platforms) | Apps/link/accounts/disconnect + UI | **Development/testing only — production is a paid plan ($150/mo) Social Watch does not use.** Free route is direct provider OAuth (TikTok, YouTube). Only revisit if revenue covers it. |
| TikTok (direct) | OAuth start/callback/accounts/disconnect-revoke + UI, encrypted tokens | Keys configured per live health. Owner: verify production app review, approved scopes, production keys, redirect URI, domain verification in TikTok portal. |
| Meta Facebook/Instagram (direct) | OAuth start/callback/accounts/disconnect-revoke + UI, encrypted tokens, Page + linked Instagram snapshot | **Implemented, free.** Owner: create Meta app + Facebook Login, redirect URI, app-role testers; business verification + App Review for advanced permissions/general users. |
| X (direct) | None (Pipedream catalog only) | No direct approval. Owner: developer terms/app setup + explicit spend approval for paid API credits. |
| YouTube/Google (direct) | OAuth start/callback/accounts/disconnect-revoke + UI, `youtube.readonly`, encrypted tokens, channel stats | **Implemented, free.** Owner: Google Cloud project, enable YouTube Data API v3, OAuth consent screen + Web client with redirect `https://www.socialwatch.net/api/connections/youtube/callback`, set `GOOGLE_CLIENT_ID` var + `GOOGLE_CLIENT_SECRET` Worker secret. Testing mode = listed test users only; verification required for general public. |
| LinkedIn (direct) | OAuth start/callback/accounts/disconnect-revoke + UI, `openid profile email`, encrypted tokens | **Implemented, free (basic sign-in/profile only).** Owner: create LinkedIn developer app, request Sign In with LinkedIn using OpenID Connect product, redirect URI, set `LINKEDIN_CLIENT_ID`/`LINKEDIN_CLIENT_SECRET`. Deeper Page/Community Management APIs still need registered legal organization + verified Page super-admin + review. |
| Reddit (direct) | None (Pipedream catalog only) | No direct integration. Owner: written commercial-use permission/contract first; ads/Reddit-content restriction must be resolved. |


### X

- Developer portal: https://console.x.com/
- Public API pricing and access information: https://developer.x.com/
- Proposed initial use: read/search public posts and retrieve public post metadata, only within the account's purchased/approved API allowance and permitted search window.
- Minimum scope: public post read/search endpoints; do not request write, DM, follower, or account-management scopes for the initial release.
- Feasibility: strongest first candidate for public post/reply/mention discovery, but **not a no-cost integration**. Current official X documentation describes pay-per-usage billing through purchased credits, with no fixed monthly subscription. Do not rely on older per-resource price figures in this document; verify the live price table in the developer console before any future approval. Do not buy credits, add a payment method, enable auto-recharge, or make API requests under the current no-spend instruction. A recent-search-only integration cannot establish older interaction history; full-archive access has separate eligibility and cost constraints.
- No-spend status: the X account sign-in is connected to the browser automation service, but that is not an X developer app, API approval, OAuth grant, or API credential. Keep X integration disabled until the owner separately approves a budget and the provider access terms.
- Review statement: Social Watch links to original public posts and shows the author, timestamp, text, and interaction type only where the endpoint and policy permit it. Users must not treat an absence of returned posts as proof that no interaction occurred.
- Owner gate: owner must personally accept current developer terms and complete any required app/project setup. Under the current no-spend instruction, stop before adding a payment method, purchasing credits, enabling auto-recharge, or making billable requests. If X later approves access and the owner separately approves a budget, store credentials only as Cloudflare Worker secrets. Never send secrets in chat or commit them to Git.

### YouTube

- Developer console: https://console.cloud.google.com/
- API documentation: https://developers.google.com/youtube/v3
- Quota and audit guidance: https://developers.google.com/youtube/data/guides/quota_and_compliance_audits
- Developer policies: https://developers.google.com/youtube/terms/developer-policies
- Implemented use: the consenting account owner connects their own YouTube channel; Social Watch shows channel name/ID/handle and subscriber/video/view counts (`channels.list?mine=true`). Public video search/comments are NOT implemented.
- Minimum scope: `https://www.googleapis.com/auth/youtube.readonly` only. No write/upload scopes.
- Feasibility: public video search and video comment threads are available within documented API limits, but this is not a universal search engine for all comments across all YouTube videos. The official quota guide currently lists a default daily allocation of 100 `search.list` calls and 10,000 units for other endpoints; `commentThreads.list` costs 1 unit per call. This is a quota allowance, not a paid subscription. The API does not provide general access to every comment by arbitrary person across YouTube. Retrieving comment threads for a YouTube post (distinct from a video) remains a pilot limited to selected launch partners; do not build or promise it unless Google grants access. Quota extensions require a compliance audit. YouTube also restricts storage, display, and use of API data.
- No-spend status: public-data requests can be designed around the default API quota using a restricted API key. Do not enable a paid billing account, request a quota extension, or authorize any charge. If Google Cloud requires billing for the selected setup, stop and ask the owner before proceeding.
- Owner gate (free, exact steps): (1) Google Cloud Console → create/select project, no billing needed. (2) Enable YouTube Data API v3. (3) OAuth consent screen: External, app name Social Watch, homepage/privacy/terms URLs on socialwatch.net, scope `youtube.readonly`; add test users while in Testing (max 100), submit verification before general-public use. (4) Credentials → OAuth client ID → Web application, redirect URI exactly `https://www.socialwatch.net/api/connections/youtube/callback`. (5) `GOOGLE_CLIENT_ID` into `worker/wrangler.jsonc` vars; `GOOGLE_CLIENT_SECRET` only via `wrangler secret put`. (6) Apply migrations, deploy API, verify `/api/health` `youtube_configured: true`, test connect/disconnect. Quota audit only if default quota is exceeded.

### Meta — Facebook and Instagram

- Developer portal: https://developers.facebook.com/
- Advanced Access and App Review FAQ: https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/data-handling-questions/faqs
- Data handling and business verification: https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/data-handling-questions/tutorial
- Proposed initial use: do not request broad public-person lookup. First investigate only approved, documented use cases for a consenting user's own professional/creator account or Page and the content that account is authorized to manage.
- Implemented use: the consenting account owner connects their own Facebook account; Social Watch shows their profile, Pages they manage, and linked Instagram Business/Creator accounts (`/me`, `/me/accounts`). No public-person lookup, no posting/messaging scopes.
- Minimum scope: `public_profile,email` (standard access) + `pages_show_list,pages_read_engagement,instagram_basic,instagram_manage_insights` (advanced access — App Review, usually with business verification, required before general users can grant them; app-role users/testers can grant them in development).
- Feasibility: Meta's standard/advanced access rules distinguish app-role testers from general users; advanced permissions/features may require a verified business and App Review. The ordinary Instagram Graph API is not a general-purpose API for searching arbitrary personal profiles or their entire interaction histories.
- Owner gate (free, exact steps): (1) developers.facebook.com → create app (Social Watch; privacy/terms/site URLs on socialwatch.net). (2) Add Facebook Login product; Valid OAuth Redirect URI exactly `https://www.socialwatch.net/api/connections/meta/callback`. (3) Add owner/testers under App Roles; Instagram must be Business/Creator linked to a managed Facebook Page. (4) App ID → `META_APP_ID` in `worker/wrangler.jsonc`; App Secret → Worker secret `META_APP_SECRET` only. (5) Deploy, verify `/api/health` `meta_configured: true`, test connect/disconnect as app-role user. (6) Business verification + App Review with screencast, then switch app Live for general users. No payment required.

### TikTok

- Developer portal: https://developers.tiktok.com/
- App review FAQ: https://developers.tiktok.com/docs/en/getting-started-faq
- App review criteria: https://developers.tiktok.com/docs/en/app-review-guidelines
- Research API eligibility: https://developers.tiktok.com/products/research-api/
- Proposed initial use: only a clearly supported Login Kit/Display API feature for a consenting user's own account, if useful to the product. Do not describe a commercial public-person investigation product as eligible for Research API.
- Feasibility: app review is required before API access. Research API access is for qualifying researchers affiliated with eligible academic or research organizations in specified regions; it is not a general commercial API entitlement.
- Owner gate: owner creates the developer app, supplies a valid redirect URI, accepts terms, and submits a current end-to-end demo video showing the actual approved integration. TikTok says review can take several days to two weeks.

### Reddit

- Developer registration: https://developers.reddit.com/app-registration
- Official data-access and commercial-use guidance: https://support.reddithelp.com/hc/en-us/articles/14945211791892-Developer-Platform-Accessing-Reddit-Data
- Proposed use: defer integration pending written permission and a clear, policy-compliant product scope.
- Critical restriction: Reddit states that commercial use of its developer tools/data requires prior permission and a contract. The site currently contains advertising integration, so Social Watch must not use Reddit API data commercially or display Reddit content in the monetized product without Reddit's written approval.
- Additional product restriction: do not build cross-platform identity matching or link a Reddit account to an off-platform identity using Reddit data. This makes Reddit a poor fit for Social Watch's cross-platform profile-comparison concept unless Reddit expressly authorizes a specific compliant use.
- Owner gate: owner must register the app with a personal Reddit account and seek Reddit's written commercial-use permission/contract before any API integration. Recheck the current registration deadline and requirements at the official portal.

### LinkedIn

- Developer portal: https://www.linkedin.com/developers/
- Sign In with LinkedIn using OpenID Connect: https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2
- API access quick start: https://learn.microsoft.com/en-us/linkedin/marketing/quick-start
- Community Management review: https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review
- Implemented use: the consenting account owner connects their own LinkedIn account; Social Watch shows their basic name/email/profile picture from the OpenID Connect userinfo endpoint. No posting, messaging, connections, Page, or arbitrary member-profile search.
- Minimum scope: `openid profile email` only (Sign In with LinkedIn using OpenID Connect product).
- Feasibility: basic sign-in/profile is a self-serve free product. Community Management APIs remain restricted to registered legal organizations for commercial use cases and require a verified business email, organization details, website/privacy policy, and verification by a super admin of the associated LinkedIn Page.
- Owner gate (free, exact steps): (1) linkedin.com/developers → Create app (Social Watch; associate a LinkedIn Page if prompted; privacy `https://www.socialwatch.net/privacy`). (2) Products tab → request **Sign In with LinkedIn using OpenID Connect**. (3) Auth tab → Authorized redirect URL exactly `https://www.socialwatch.net/api/connections/linkedin/callback`. (4) Client ID → `LINKEDIN_CLIENT_ID` in `worker/wrangler.jsonc`; Client Secret → Worker secret `LINKEDIN_CLIENT_SECRET` only. (5) Deploy, verify `/api/health` `linkedin_configured: true`, test connect/disconnect. Community Management access remains a separate legal-organization/Page-admin review.

### Snapchat (Login Kit)

- Developer portal: https://kit.snapchat.com (docs: https://developers.snap.com/snap-kit/login-kit/overview)
- Implemented use: the consenting account owner connects their own Snapchat account via Login Kit OAuth2 (server-side authorization-code flow with PKCE, signed state, encrypted tokens in D1, `/api/connections/snapchat/start|callback|accounts`, DELETE disconnect). Social Watch shows only the display name, app-specific external ID, and Bitmoji avatar returned by `POST https://kit.snapchat.com/v1/me`. Login Kit provides **no** access to snaps, messages, friends, or contacts — do not claim otherwise.
- Minimum scopes: `https://auth.snapchat.com/oauth2/api/user.display_name`, `https://auth.snapchat.com/oauth2/api/user.external_id`, `https://auth.snapchat.com/oauth2/api/user.bitmoji.avatar` (Bitmoji is user-toggleable).
- Endpoints: authorize `https://accounts.snapchat.com/accounts/oauth2/auth`, token `https://accounts.snapchat.com/accounts/oauth2/token` (code expires in 10 minutes; access token ~1 hour, refresh token issued). Snapchat documents no server token-revocation endpoint, so disconnect deletes Social Watch's stored token locally and tells the user they can also revoke in Snapchat Settings — never claim external revocation.
- Feasibility/review: free. The portal issues separate **Staging** and **Production** OAuth client IDs. Staging works before review but only for Snapchat accounts listed as testers in the portal; the **Production** client ID only works after Snap reviews and approves the app, so general-public connection requires submitting the app version for review and activating the approved version on Production.
- Current state (2026-12-13): Snap Kit organization **Social Watch** `8da8a740-5baf-489c-9ab3-c2d6395be37b`, app `103cdd21-8f5a-45e0-b66e-f81155e4c38d`. **Staging is active** with tester `bee267904`; the Staging Confidential OAuth Client ID `ba633f2f-fe5a-431d-848a-153fd8edab29` is wired as `SNAPCHAT_CLIENT_ID` in `worker/wrangler.jsonc` (client IDs are not secret). The matching client secret must be added by Brandon in Cloudflare only as Worker secret `SNAPCHAT_CLIENT_SECRET` on social-watch-api — never in chat or source; until then `/api/health` reports `snapchat_configured: false`. **Production has not been submitted** for Snap review, so only listed testers can connect — the workspace card says exactly that.
- Remaining owner steps: (1) Add `SNAPCHAT_CLIENT_SECRET` in Cloudflare (dashboard for social-watch-api, or `npx wrangler secret put SNAPCHAT_CLIENT_SECRET --config worker/wrangler.jsonc`). (2) Verify `/api/health` shows `snapchat_configured: true`, then test Connect Snapchat / Disconnect as tester `bee267904`. (3) For the general public: submit the app version for Snap review with an honest demo of the consent flow, and after approval swap in the **Production** Client ID/secret and activate the approved version on Production.


### X and Reddit — next steps (2026-12-13)

- **In-app status:** Connections now shows honest "not connected yet" cards for X and Reddit. No OAuth button, no claimed connection, no invented official handles. Users are routed to Public Footprint Check, which already includes public `site:x.com` / `site:reddit.com` searches and direct public profile links.
- **Official profiles:** LinkedIn Company Page is live at https://www.linkedin.com/company/socialwatch-net/. X handle creation and Reddit presence were still pending at time of writing — do not publish a handle in the app until it is verified live and controlled by Brandon.
- **X next step:** owner creates/claims the official X profile, then (only with explicit budget approval) creates a developer app at https://console.x.com/, accepts terms, verifies current pay-per-usage credit pricing, and funds credits. Only then implement OAuth 2.0 PKCE (`/api/connections/x/start|callback|accounts`, DELETE disconnect, read-only scopes first), store secrets in Cloudflare only, and update the card copy after a live test.
- **Reddit next step:** owner registers at https://developers.reddit.com/app-registration and requests written commercial-use permission/contract, specifically resolving the advertising/Monetag display restriction and cross-platform identity-matching limits. No API integration, scraping, or unofficial access before that written grant. Only then implement OAuth (`/api/connections/reddit/start|callback|accounts`, DELETE disconnect, minimum scopes) and update the card after a live test.

## 4. What is ready in the product today (2026-12-11)

- Public website and workspace are deployed at https://www.socialwatch.net and https://www.socialwatch.net/app.
- Pipedream Connect is implemented end to end: app catalog search, connect-link creation, connected-account listing, and disconnect (`/api/connections/pipedream/*`), with workspace UI. Live health reports it enabled, in the **development** environment.
- Direct TikTok OAuth is implemented end to end: start/callback with signed state, encrypted token storage in D1, account listing, and disconnect with TikTok token revocation (`/api/connections/tiktok/*`), with workspace UI. Live health reports TikTok configured; production app-review status must be verified by the owner in the TikTok portal.
- Direct YouTube/Google OAuth is implemented end to end in code (`/api/connections/youtube/*`, `youtube.readonly`, encrypted tokens, channel stats, disconnect with Google token revocation, workspace UI); it becomes usable once the owner completes the free Google Cloud setup above — `youtube_configured` in `/api/health` reports whether keys are set.
- Direct Meta (Facebook + Instagram) OAuth is implemented end to end in code (`/api/connections/meta/*`, read-only scopes, encrypted tokens, Page/Instagram snapshot, disconnect via `DELETE /me/permissions`, workspace UI); it becomes usable once the owner creates the Meta app and sets `META_APP_ID`/`META_APP_SECRET`, and general-user use of advanced permissions needs App Review.
- Direct LinkedIn OAuth is implemented end to end in code (`/api/connections/linkedin/*`, `openid profile email`, encrypted tokens, basic profile snapshot, disconnect with LinkedIn token revocation, workspace UI); it becomes usable once the owner creates the free LinkedIn developer app and sets the keys — `linkedin_configured` in `/api/health` reports whether keys are set.
- Direct Snapchat Login Kit OAuth is implemented end to end in code (`/api/connections/snapchat/*`, PKCE, identity-only scopes, encrypted tokens, local-token-delete disconnect, workspace UI); the Snap Kit app exists with Staging active (tester `bee267904`) and the Staging Client ID wired in `worker/wrangler.jsonc`, pending the owner adding `SNAPCHAT_CLIENT_SECRET` in Cloudflare; general-public use needs Snap app review/approval (Production not submitted) — `snapchat_configured` in `/api/health` reports whether both keys are set.
- Privacy export, consent revocation, and account deletion routes revoke Pipedream, TikTok, YouTube, Meta, and LinkedIn connections and delete stored Snapchat tokens locally.
- The product's stated principles prohibit private-message access, password collection, covert monitoring, and unsupported relationship conclusions.
- Still required before production claims: Google Cloud OAuth client + consent-screen verification for general users, TikTok production verification, managed token-key encryption + rotation, and each direct provider's approval below. Pipedream production is paid and intentionally not used.

## 5. Pre-submission consistency blockers

- **Advertising and consent gate:** the public Privacy Policy and Terms now disclose both the Google AdSense code and Monetag tag/service-worker installation. Monetag is restricted to eligible public information pages; workspace, investigation, checklist, privacy, terms, and contact pages are excluded from Monetag script injection. The site still has no universal cookie-consent manager. Before provider review or broad launch, verify each provider's approval and current delivery, confirm consent/opt-out handling for every visitor region, and obtain legal review. Do not claim that ads are being served or that earnings are generated without dashboard evidence.
- **Reddit incompatibility:** Reddit's current official policy says Reddit content cannot be displayed in an app/site that runs advertisements. If Monetag remains active on Social Watch, do not display Reddit API content anywhere in that monetized product unless Reddit gives explicit written permission that specifically resolves this restriction. Safest default is to leave Reddit integration disabled.
- **Feature/demo accuracy:** demo videos and application statements must show the actual implemented flow for that provider (Pipedream Connect authorization, or direct TikTok OAuth) and must not imply automated monitoring, alerts, or direct approvals that do not exist. Record the demo against the exact scopes requested.

## 6. Review materials to prepare

1. Current production URLs above.
2. A short screen recording of the actual public-source workflow, showing inputs, search links, source attribution, limitations, and browser-local evidence timeline.
3. Screenshots of privacy, terms, contact, consent, and account deletion/revocation UX once those features exist.
4. A data-flow diagram listing provider -> Social Watch API -> minimal fields stored -> user display -> deletion/retention.
5. A permission-by-permission justification. Request only the permissions used in the submitted build.
6. A security summary covering encryption, access control, retention, deletion, incident response, and credential handling.
7. A support email monitored by the operator and a verified business domain/email if the provider requires one.
8. Legal review of privacy policy, terms, retention, and the commercial/advertising model before submitting applications that require those representations.

## 7. Exact owner-only actions still required

Known operator structure from the project setup: Social Watch operates as a sole proprietorship in Washington under the DBA/trade name Social Watch. It is an online software/platform business, not a mobile vendor. The exact legal name and registered business address have not been supplied and must be entered by the owner directly in provider portals; do not guess or place those details in source control.

These cannot truthfully be completed by an assistant without the account holder's login, legal authority, or signature:

- Enter the exact legal proprietor name, registered business address, Washington jurisdiction, and any applicable DBA/registration details directly in the relevant provider portal. Use the exact legal records; do not substitute the DBA for the legal name where a legal name is requested.
- Verify control of the business website/domain and a business email address where required.
- Personally accept developer/platform terms and complete identity/business verification.
- Complete any provider's organization/Page administrator verification.
- Submit each application and any compliance/data-handling declarations.
- Approve any paid API credit purchase or billing authorization.
- Add issued API keys/client secrets to Cloudflare Worker secrets using the secure dashboard/CLI. Never paste secrets into a chat or source file.
- Approve the final legal/privacy/retention text after qualified review.

## 8. Safe sequencing

1. **YouTube/Google free setup** — owner completes the Google Cloud steps above; deploy; test connect/disconnect as a test user; submit consent-screen verification for general users. Pipedream stays development/testing (paid production not used).
2. **TikTok production verification** — owner confirms app review approval, production keys in Cloudflare secrets, approved scopes, redirect URI, and domain verification; submit review/demo if not approved.
3. **Meta free setup** — owner creates the Meta app/Facebook Login, sets keys, tests as app-role user; then business verification + App Review for general users. Do not promise arbitrary public profile search.
4. Additional direct free providers as feasible; YouTube public search/comments only if a real feature needs it, within default quota.
5. X public read/search access — only with explicit owner spend approval for API credits.
6. Reddit — hold until written commercial permission and product-scope compatibility are confirmed.
7. Snapchat Login Kit — Snap Kit app created, Staging active with tester `bee267904` and Staging Client ID wired; owner adds `SNAPCHAT_CLIENT_SECRET` in Cloudflare, tests on Staging, then submits for Snap review for Production/general-public use (steps in §3 Snapchat).
8. LinkedIn basic sign-in — owner creates the free developer app + OpenID Connect product, sets keys, tests connect/disconnect. Deeper Community Management APIs still hold until the operator has a registered legal organization and verified organization Page.

**Do not claim "officially integrated", "approved", or "monitoring" for any provider until the provider has granted the access, credentials are configured, integration tests pass, and the production UI accurately describes what is available.**

## 9. Dating apps (Tinder, Bumble, Hinge, Match, OkCupid, Plenty of Fish)

Checked 2026-12-13: none of these offer a public OAuth flow or developer/partner API for third-party access to user accounts, matches, or messages. Unofficial reverse-engineered APIs and session-token extraction exist but violate the platforms' terms and risk account bans; Social Watch must not use them, must not automate swiping/messaging, and must never ask for dating-app passwords or tokens.

Legitimate route shipped instead: **own-data export import**. Each partner requests their own export from the app (e.g. Tinder Manage My Account → Download My Information; the ZIP may include profile, preferences, photos, messaging and swipe/match activity per Tinder Help) and may willingly share the JSON. Social Watch summarizes it client-side only (activity/message counts and date ranges, no message bodies, no upload or server storage).

An official integration would require a written partnership/API agreement directly with Match Group (Tinder/Hinge/Match/OkCupid), Bumble Inc., or the relevant operator, including their app review, permitted scopes, data-handling terms, and user-consent flow. Until such an agreement exists, do not claim dating apps are "connected", "integrated", or "monitored".


## X and Reddit OAuth — code ready, keys/permission pending (2026-12-13)

- X: OAuth2 PKCE implemented, scopes `tweet.read users.read offline.access`, redirect `https://www.socialwatch.net/api/connections/x/callback`, endpoints start/callback/accounts/DELETE, encrypted tokens, server-side oauth_states, health `x_configured`. Required Cloudflare secrets: `X_CLIENT_ID`, `X_CLIENT_SECRET` (optional `X_SCOPES`). Not live until keys configured and a real connect is tested; X API profile/data may require paid credits/app approval — profile errors are shown honestly.
- Reddit: OAuth2 implemented, scope `identity`, redirect `https://www.socialwatch.net/api/connections/reddit/callback`, endpoints start/callback/accounts/DELETE, encrypted tokens, server-side oauth_states, health `reddit_configured`. Required Cloudflare secrets: `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` (optional `REDDIT_SCOPES`, `REDDIT_USER_AGENT`). Not for public/commercial use until Reddit grants written commercial permission/contract and a real connect is tested.
