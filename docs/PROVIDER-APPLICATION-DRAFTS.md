# Social Watch provider application drafts

Status: draft wording only; no provider applications submitted.

## Shared product description

Social Watch is a web application for organizing public-source research and user-authorized social-account information. Users can enter public profile identifiers, follow external search links to publicly visible material, and organize source links and observations in a temporary evidence timeline. The product displays source provenance and does not claim that an absence of results proves no interaction occurred. The current production feature uses external search links; it does not yet retrieve social data through provider APIs.

## YouTube Data API v3

Portal: https://console.cloud.google.com/
API: https://developers.google.com/youtube/v3
Project display name: Social Watch
Purpose: Search public videos and retrieve public comment threads for videos selected by the user, within YouTube API policy and quota limits.
Initial access: Public data only, using an API key restricted to YouTube Data API v3 and the production website where applicable. Do not request OAuth access to private user data in the first release.
Review note: The product does not offer universal search across all YouTube comments or all comments authored by an arbitrary person. It retrieves only resources made available by supported API endpoints.
Not yet submitted: Google Cloud project selection/creation, API enablement, key creation and restrictions require the account owner to sign in and complete any displayed terms.

## TikTok for Developers

Portal: https://developers.tiktok.com/
App name: Social Watch
Website: https://www.socialwatch.net/
Privacy policy: https://www.socialwatch.net/privacy.html
Terms: https://www.socialwatch.net/terms.html
Proposed narrow product: Login Kit or Display API only for a consenting user's own TikTok account, if the actual feature is implemented and supported.
Description draft: Social Watch helps users organize public-source research and, where supported, view information from their own TikTok account after explicit authorization. It does not access private messages, hidden profiles, or other users' private account data.
Not ready to submit: TikTok requires a valid web redirect URI, verified website/privacy/terms URLs, a configured product and scope, and an end-to-end demo video showing the live integration. The current site does not yet have a verified TikTok OAuth callback or working TikTok API feature. Do not submit an inaccurate demo or request Research API access for this commercial product.

## LinkedIn

Portal: https://www.linkedin.com/developers/
App name: Social Watch
Privacy policy: https://www.socialwatch.net/privacy.html
Website: https://www.socialwatch.net/
Proposed use: Only a supported consenting-member or organization Page workflow after selecting the appropriate LinkedIn product and implementing it. Do not request arbitrary member-profile interaction search.
Description draft: Social Watch organizes user-authorized information and publicly accessible source links with provenance. Any LinkedIn data access will be limited to the permissions and products LinkedIn approves and the member or Page administrator authorizes.
Not ready to create/submit: LinkedIn requires an owner-controlled LinkedIn account and, for relevant products, association with a LinkedIn Page. The Page association is permanent and may require a Page super admin to approve it. The owner must select the correct Page and accept the platform terms.

## X

Portal: https://console.x.com/
Proposed use: Public post read/search only, with direct source links and within purchased API allowance.
Do not request write, DM, follower, or account-management scopes for the initial release.
Not submitted: X uses consumption-based paid API access. No credits, payment method, auto-recharge, or billable calls are authorized.

## Required owner actions

1. Sign in to each provider using the owner's genuine account; do not create substitute or fake identities.
2. Personally accept current developer terms and complete any identity, organization, Page, or domain verification.
3. For TikTok, implement and test the OAuth redirect and demo before requesting review.
4. For LinkedIn, confirm the correct company Page exists and that the owner is an authorized Page admin before associating it.
5. For YouTube, create/select the Google Cloud project, enable YouTube Data API v3, and create a restricted public-data API key.
6. For X, decide a spending limit before enabling paid API access.
7. Put issued secrets only in Cloudflare Worker secrets; never paste them into chat or commit them to Git.

Official requirements:
- TikTok app creation: https://developers.tiktok.com/docs/en/getting-started-create-an-app
- TikTok review: https://developers.tiktok.com/docs/en/app-review-guidelines
- LinkedIn API access: https://www.linkedin.com/help/linkedin/answer/a525039
- LinkedIn Page association: https://www.linkedin.com/help/linkedin/answer/a548360
- YouTube authentication: https://developers.google.com/youtube/data/guides/authentication
- X developer pricing: https://developer.x.com/

These drafts are not submitted applications, approvals, or live integrations.