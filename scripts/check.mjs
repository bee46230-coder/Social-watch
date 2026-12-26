#!/usr/bin/env node
// Local consistency checks. No network, no credentials.
// Run: npm run check
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
const fail = (msg) => { console.error("FAIL:", msg); failures++; };
const ok = (msg) => console.log("PASS:", msg);

// 1. Embedded PAGES in src/index.ts must match public/ (run npm run build:pages).
const src = readFileSync(join(root, "src/index.ts"), "utf8");
const embedded = {};
for (const m of src.matchAll(/"(\/[^"]*)":\{"body":"([A-Za-z0-9+/=]+)"/g)) {
  embedded[m[1]] = Buffer.from(m[2], "base64");
}
const routeFile = {
  "/": "index.html", "/about": "about.html", "/guide": "guide.html",
  "/checklist": "checklist.html", "/privacy": "privacy.html",
  "/terms": "terms.html", "/contact": "contact.html",
  "/tiktok-ads": "tiktok-ads.html", "/investigations": "investigations.html",
  "/photo-compare": "photo-compare.html", "/public-footprint": "public-footprint.html",
  "/dating-export": "dating-export.html", "/compatibility": "compatibility.html",
  "/advisor": "advisor.html", "/partners": "partners.html", "/resources": "resources.html",
  "/guides": "guides.html",
  "/guides/rebuild-trust-after-social-media-secrecy": "guide-rebuild-trust-after-social-media-secrecy.html",
  "/guides/social-media-boundaries-checklist-couples": "guide-social-media-boundaries-checklist-couples.html",
  "/guides/how-reverse-image-search-works": "guide-how-reverse-image-search-works.html",
  "/guides/public-footprint-cleanup": "guide-public-footprint-cleanup.html",
  "/guides/dating-app-data-exports-explained": "guide-dating-app-data-exports-explained.html",
  "/guides/photo-similarity-vs-facial-recognition": "guide-photo-similarity-vs-facial-recognition.html",
  "/guides/data-broker-removal-steps": "guide-data-broker-removal-steps.html",
  "/guides/relationship-transparency-agreement": "guide-relationship-transparency-agreement.html",
  "/guides/compatibility-communication": "guide-compatibility-communication.html",
  "/guides/verify-a-photo-without-facial-recognition": "guide-verify-a-photo-without-facial-recognition.html",
  "/app": "app.html", "/admin": "admin.html", "/icon.svg": "icon.svg",
  "/favicon.ico": "favicon.ico", "/apple-touch-icon.png": "apple-touch-icon.png",
  "/manifest.webmanifest": "manifest.webmanifest", "/robots.txt": "robots.txt",
  "/sitemap.xml": "sitemap.xml", "/ads.txt": "ads.txt",
};
for (const [route, file] of Object.entries(routeFile)) {
  const path = join(root, "public", file);
  const pub = existsSync(path) ? readFileSync(path)
    : Buffer.from(readFileSync(path + ".b64", "utf8").replace(/\s+/g, ""), "base64");
  if (!embedded[route]) fail(`embedded page missing: ${route}`);
  else if (!embedded[route].equals(pub)) fail(`embedded ${route} differs from public/${file} — run npm run build:pages`);
}
if (!failures) ok("embedded pages match public/");

// 2. No preview / not-enabled wording in user-facing pages.
const banned = [/work preview/i, /product preview/i, /early[- ]access preview/i,
  /workspace preview/i, /connections are not enabled/i, /does not connect to/i,
  /no social accounts are connected/i, /integrations are not enabled/i];
for (const file of readdirSync(join(root, "public")).filter((f) => f.endsWith(".html"))) {
  const text = readFileSync(join(root, "public", file), "utf8");
  for (const re of banned) if (re.test(text)) fail(`public/${file} still matches ${re}`);
}
ok("preview-wording scan done");

// 3. Internal links use clean URLs; sitemap/canonicals are clean.
for (const file of readdirSync(join(root, "public")).filter((f) => f.endsWith(".html"))) {
  const text = readFileSync(join(root, "public", file), "utf8");
  const bad = text.match(/href="\/(about|guide|checklist|privacy|terms|contact|tiktok-ads|investigations|app|admin|photo-compare|public-footprint|dating-export)\.html"/g);
  if (bad) fail(`public/${file} has .html internal links: ${bad.join(", ")}`);
  if (/canonical" href="https:\/\/www\.socialwatch\.net\/[a-z-]+\.html"/.test(text)) {
    fail(`public/${file} canonical points at a .html URL`);
  }
}
const sitemap = readFileSync(join(root, "public/sitemap.xml"), "utf8");
if (sitemap.includes(".html</loc>")) fail("sitemap lists a .html URL");
else ok("clean URLs in links, canonicals, sitemap");

// 4. Inline scripts compile; TikTok + YouTube + Meta + LinkedIn + Pipedream connection UI present in app.
for (const file of ["app.html", "admin.html", "index.html"]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  for (const m of text.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    try { new vm.Script(m[1]); } catch (e) { fail(`public/${file} inline script does not compile: ${e.message}`); }
  }
}
const app = readFileSync(join(root, "public/app.html"), "utf8");
for (const needle of ["tiktokConnect", "/connections/tiktok/start", "/connections/tiktok/accounts",
                      "youtubeConnect", "/connections/youtube/start", "/connections/youtube/accounts",
                      "metaConnect", "/connections/meta/start", "/connections/meta/accounts",
                      "linkedinConnect", "/connections/linkedin/start", "/connections/linkedin/accounts",
                      "pipedreamConnect", "/connections/pipedream/link",
                      "photoFiles", "reverseUrl", "lens.google.com/uploadbyurl",
                      "does not identify people or faces",
                      "fpConsent", "fpGo", "Public Footprint Check", "Known Connections",
                      "no reverse phone/name database", "duckduckgo.com", "site:",
                      "sw_known_connections",
                      "datingConsent", "datingFile", "Dating data export import",
                      "advisorSend", "/advisor", "Ask Social Watch",
                      "cannot tell you whether someone is cheating",
                      "No official connect available", "facebook.com/search/people",
                      "facebook.com/search/top", "may redirect to your own profile"]) {
  if (!app.includes(needle)) fail(`public/app.html missing ${needle}`);
}
ok("inline scripts compile; connection UI present");

// 5. Frontend worker syntax (strip the generated PAGES line first).
const workerCode = src.replace(/const PAGES = \{.*\};/s, "const PAGES = {};")
  .replace("export default", "const _default =");
try { new vm.Script(workerCode); ok("frontend worker compiles"); }
catch (e) { fail(`src/index.ts does not compile: ${e.message}`); }


// 6. SEO landing pages + OG tags + sitemap entries.
for (const [file, needle] of [["photo-compare.html", "/app#photo"],
                              ["public-footprint.html", "/app#footprint"],
                              ["dating-export.html", "/app#dating"]]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  if (!text.includes(needle)) fail(`public/${file} missing CTA ${needle}`);
  if (!text.includes("og:title")) fail(`public/${file} missing OG tags`);
  if (!sitemap.includes(file.replace(".html", ""))) fail(`sitemap missing ${file}`);
}
for (const file of ["index.html", "about.html", "guide.html", "checklist.html",
                    "privacy.html", "terms.html", "contact.html",
                    "investigations.html", "tiktok-ads.html"]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  if (!text.includes("og:title") || !text.includes("twitter:card"))
    fail(`public/${file} missing OG/Twitter tags`);
}
ok("SEO landing pages, OG tags, sitemap entries present");
for (const file of ["index.html", "app.html"]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  if (!text.includes("buy.stripe.com/14AeV6aBcckSaqc8Od5os03")) fail(`public/${file} missing support link`);
}
ok("support link present");
const appText = readFileSync(join(root, "public/app.html"), "utf8");
for (const needle of ["premiumUpgrade", "premiumPortal", "premiumReport", "$9.99", "3-day"]) {
  if (!appText.includes(needle)) fail(`public/app.html missing ${needle}`);
}
const workerText = readFileSync(join(root, "worker/src/index.ts"), "utf8");
for (const needle of ["isPremium", "FREE_LIMITS", "/api/premium/report", "premium_required"]) {
  if (!workerText.includes(needle)) fail(`worker missing ${needle}`);
}
const wrangler = readFileSync(join(root, "worker/wrangler.jsonc"), "utf8");
if (!wrangler.includes("price_1UmJ596V7DohW13jfeZuzQU3")) fail("wrangler STRIPE_PRICE_ID is not the $9.99 price");
ok("premium billing UI, entitlements, price present");
// 7. Promoter referral tracking + partners/resources pages.
for (const [file, needles] of [["partners.html", ["30%", "12", "$20", "30-day", "bee46230@gmail.com", "self-referral", "FTC"]],
                               ["resources.html", ["Affiliate disclosure", "go.online-therapy.com/aff_c?offer_id=2", "aff_id=6513", "sponsored nofollow noopener", "at no extra cost to you"]],
                               ["index.html", ["sw_ref", "/partners", "/resources"]],
                               ["app.html", ["sw_ref", "ref:ref"]]]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  for (const needle of needles) if (!text.includes(needle)) fail(`public/${file} missing ${needle}`);
}
for (const needle of ["allow_promotion_codes", "metadata[ref]", "subscription_data[metadata][ref]", '"client_reference_id":user.id']) {
  if (!workerText.includes(needle)) fail(`worker missing ${needle}`);
}
if (!sitemap.includes("/partners") || !sitemap.includes("/resources")) fail("sitemap missing partners/resources");
ok("promoter referral tracking, partners and resources pages present");
// 8. First-party aggregate analytics: allowlists, no identifiers, disclosure.
for (const needle of ["ANALYTICS_EVENTS","ANALYTICS_PAGES","ANALYTICS_SOURCES","/api/analytics/event","analytics_events","funnel"]) {
  if (!workerText.includes(needle)) fail(`worker missing analytics ${needle}`);
}
for (const [file, needles] of [["resources.html",["data-sw-event=\"affiliate_click\"","online-therapy","incogni","deleteme","/api/analytics/event"]],
                               ["index.html",["/api/analytics/event","doNotTrack"]],
                               ["app.html",["/api/analytics/event","doNotTrack"]],
                               ["privacy.html",["First-party product analytics","Do Not Track"]],
                               ["admin.html",["Product funnel","affiliate clicks"]]]) {
  const text = readFileSync(join(root, "public", file), "utf8");
  for (const needle of needles) if (!text.includes(needle)) fail(`public/${file} missing analytics ${needle}`);
}
ok("first-party aggregate analytics, funnel admin, disclosure present");
// 9. Reverse image search: local-only preview, consent gate, engine links,
//    aggregate click tagging only (never image/URL/fingerprint).
for (const needle of ["reverseConsent","reverseDrop","reverseFile","reverse_search_click","tineye.com/search?url=","lens.google.com/uploadbyurl","How to read reverse-search results","EXIF"]) {
  if (!readFileSync(join(root,"public","app.html"),"utf8").includes(needle)) fail(`app.html missing reverse-search ${needle}`);
}
for (const needle of ["reverse_search_click","google-lens","bing-visual","yandex-images","tineye"]) {
  if (!workerText.includes(needle)) fail(`worker analytics allowlist missing ${needle}`);
}
if (!readFileSync(join(root,"public","privacy.html"),"utf8").includes("TinEye")) fail("privacy.html missing TinEye reverse-search disclosure");
ok("reverse image search local preview, consent, engines, disclosure present");
// 10. API health schema v2: component status, latency, honest provider
//     states, timeouts, request ids; v1 flat fields must stay.
for (const needle of ["HEALTH_SCHEMA","healthResponse","provider_pending","development_only","latency_ms","response_time_ms","fetchWithTimeout","AbortSignal.timeout","x-request-id","method_not_allowed","meta_configured","reddit_configured","pipedream_environment"]) {
  if (!workerText.includes(needle)) fail(`worker health missing ${needle}`);
}
ok("API health v2 components, latency, honest provider states present");
if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll checks passed.");
