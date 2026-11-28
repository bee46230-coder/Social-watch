# AdSense publisher-policy review — 2026-11-27

Scope: live public pages were fetched on 2026-11-27. This is a site-content audit, not an authenticated AdSense Policy Center diagnosis.

## Important distinction

The text the owner supplied is the general Google Publisher Policies reference page. It is not a site-specific Policy Center enforcement or a personalized violation notice. The actual affected site/page, issue label, and enforcement status remain unknown until the account Policy Center details are supplied.

## New finding: ads.txt

The live URL https://www.socialwatch.net/ads.txt was fetched successfully and currently returns exactly:

`google.com, pub-2019409179351222, DIRECT, f08c47fec0942fa0`

This matches the known AdSense publisher ID. The AdSense Sites screen pasted by the owner says its last crawl was Nov 26, 2026 at 8:20 PM EST and still reports "Not found." This is likely a crawl/status refresh delay or a discrepancy between Google's crawler and the current live response; it is not proof that the publisher ID is missing. Google says ads.txt status can take a few days to update and, for low-request sites, up to a month. Recheck the URL and AdSense status after recrawl; if it remains Not found, use AdSense's "Fix now" / ads.txt snippet instructions and check crawler access, redirects, and exact root-domain response. Do not change the already matching line without a reason. Google describes ads.txt as highly recommended, not mandatory.

## Live-site findings

- Homepage currently describes Social Watch as consent-first, says social connections and automated monitoring are not enabled, and expressly excludes covert monitoring, location tracking, passwords, private messages, and restricted data.
- Workspace preview says no accounts are connected, no real activity is monitored, and no social data is collected. It has no social integrations enabled.
- Guide page is original educational content about voluntary permission, public/private boundaries, source context, and minimization.
- Checklist page is a browser-only educational tool. It states entries are not sent to the server and excludes private messages, passwords, codes, restricted posts, and hidden account activity.
- About page says the service is early-stage and does not search for or monitor people.
- Terms prohibit stalking, harassment, doxxing, secret monitoring, profiling, and unauthorized access.
- Privacy policy and terms both currently disclose that no cookie-consent management platform/preference center is operating.
- Privacy policy says AdSense and Monetag tags are loaded on the homepage, guide, and checklist only. It also says ads may process technical/browser identifiers and cookies.

## Policy risks to investigate

1. **Consent / privacy disclosures:** A disclosed absence of a CMP is a real implementation gap for regions where a provider-certified consent solution is required. Configure Google's European-regulations message in the signed-in AdSense account and separately verify that every ad network tag honors consent signals. Do not claim this alone is the known rejection reason.
2. **Low-value / under-construction inventory:** The live product is explicitly early access and the workspace preview has no live social integrations or activity. Google prohibits ads on pages without publisher content, with low-value content, or under construction. Keep ad code off empty preview, navigation, error, or unfinished pages. The currently reported ad-bearing pages are homepage, guide, and checklist; review each for substantive original content and avoid thin placeholder pages.
3. **Unauthorized monitoring / enabling dishonest behavior:** Google prohibits products that enable tracking or monitoring another person without authorization. The current live copy has meaningful safeguards and says no monitoring is enabled. Keep product descriptions, screenshots, page titles, ads, and future feature claims consistent with those limits. Do not market secret partner monitoring, profile scoring, or access to private activity.
4. **Privacy policy consistency:** The current privacy policy is unusually candid that no CMP exists. Update it only after the consent platform is actually configured and tested; do not state compliance prematurely.

## Recommended sequence

1. Obtain the actual Policy Center enforcement label and affected URL(s).
2. Configure and publish Google's certified European-regulations message for socialwatch.net in AdSense, after owner review.
3. Test consent accept/reject/customize/reopen/withdraw on the homepage, guide, and checklist, including whether both Google and Monetag tags respect the applicable signals.
4. Keep ads off unfinished or low-content screens; assess each ad-bearing page for original, useful content.
5. Recheck public wording and screenshots for any implication of covert or unauthorized person-monitoring.
6. Only after the identified issue is corrected, request review in AdSense.

## Sources

- Google Publisher Policies: https://support.google.com/adsense/answer/10502938
- Enabling dishonest behavior: https://support.google.com/publisherpolicies/answer/10436828
- Google-served ads on screens without publisher-content: https://support.google.com/publisherpolicies/answer/11112688
- Google ads.txt guide: https://support.google.com/adsense/answer/12171612
- Understanding Policy Center issues and reviews: https://support.google.com/adsense/answer/10008391
- Current site pages reviewed: https://www.socialwatch.net/ ; https://www.socialwatch.net/guide.html ; https://www.socialwatch.net/checklist.html ; https://www.socialwatch.net/privacy.html ; https://www.socialwatch.net/terms.html

No production code, ad tags, AdSense settings, or live site content were changed during this audit.
