# Social Watch consent-management setup

Status date: 2026-11-27

## Verified production facts

- The public frontend is served by the Cloudflare Worker configured in `wrangler.jsonc`; GitHub Actions deploys it from `main` using `.github/workflows/deploy-frontend.yml`.
- The AdSense publisher tag for `ca-pub-2019409179351222` is present on `public/index.html`, `public/guide.html`, and `public/checklist.html`.
- The Monetag zone tag for zone `12358439` is present on those same three pages.
- `public/privacy.html` currently states that no consent-management platform or preference center is operating.
- No consent platform has yet been configured or verified in the AdSense account.

## Google-supported CMP path

Google's publisher guidance says personalized ads to users in the EEA, UK, and Switzerland require a Google-certified CMP that integrates with the IAB Transparency and Consent Framework (TCF). Google's own CMP is certified for web and app (TCF CMP ID 300). The AdSense Privacy & messaging European-regulations message is therefore the preferred first route; a separate paid CMP subscription is not required just to use Google's own CMP.

Account-owner steps:

1. Sign in to the AdSense account.
2. Open **Privacy & messaging**.
3. Open the **European regulations** message card and create/manage the message.
4. Select `socialwatch.net`, add the privacy-policy URL `https://www.socialwatch.net/privacy.html`, and configure the languages and user choices.
5. Review the ad-technology-provider choices and publish the message.
6. Confirm the message is published and the site is listed as selected.

Google's official setup instructions:
- https://support.google.com/adsense/answer/7670013
- https://support.google.com/adsense/answer/13554116
- https://support.google.com/adsense/answer/16918505

## Implementation and verification work still required

- Verify the exact Google CMP integration/serving behavior on all three ad-supported pages after the AdSense message is published. Do not assume the account-side publish alone proves all third-party tags are gated.
- Review Monetag's own consent requirements and its supported consent-signal integration. Do not assume Google's CMP automatically controls Monetag's tag.
- Ensure no advertising or non-essential storage tag fires before the required consent signal in jurisdictions where consent is required.
- Provide a persistent way to reopen consent preferences and withdraw/change consent.
- Test first visit, accept, reject, custom choice, revisit, and withdrawal in a clean browser profile; inspect network requests and stored cookies/local storage.
- Update the public privacy policy only after the actual provider configuration is known. It must accurately describe the active CMP, vendors, purposes, and controls.
- Keep ads off or appropriately restricted where required until consent handling is verified; do not represent a visual banner alone as compliance.

## AdSense Policy Center issue remains separate

The account's exact policy issue has not yet been retrieved. The previously received Google email only said the site was not ready and did not specify the violation. Google's current help article lists possible restricted-ad-personalization issue labels including **No CMP**, **CMP not certified**, **Low coverage**, and **TCF errors**. These are diagnostic possibilities, not a statement that any one is the user's actual violation. Google says a newly adopted certified CMP may take up to 48 hours to clear a related Policy Center issue after correct implementation.

After account access is available, open **Policy center**, select the row for `socialwatch.net`, choose **Fix** in the Action column, and read the **Issue details** page. Do not click any confirmation that claims an issue is fixed until the underlying issue has actually been corrected.

## Current boundary

This file is an implementation plan only. It does not enable a CMP, alter ad tags, change account settings, or deploy code.
