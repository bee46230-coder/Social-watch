#!/usr/bin/env node
// Regenerates the embedded PAGES map in src/index.ts from public/.
// The frontend Worker serves these pages itself (run_worker_first), so editing
// public/*.html alone does NOT change what is deployed. Run this after any
// public/ edit, before deploying:  npm run build:pages
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// route -> [file in public/, content type]
const ROUTES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/about": ["about.html", "text/html; charset=utf-8"],
  "/guide": ["guide.html", "text/html; charset=utf-8"],
  "/checklist": ["checklist.html", "text/html; charset=utf-8"],
  "/privacy": ["privacy.html", "text/html; charset=utf-8"],
  "/terms": ["terms.html", "text/html; charset=utf-8"],
  "/contact": ["contact.html", "text/html; charset=utf-8"],
  "/tiktok-ads": ["tiktok-ads.html", "text/html; charset=utf-8"],
  "/investigations": ["investigations.html", "text/html; charset=utf-8"],
  "/photo-compare": ["photo-compare.html", "text/html; charset=utf-8"],
  "/public-footprint": ["public-footprint.html", "text/html; charset=utf-8"],
  "/dating-export": ["dating-export.html", "text/html; charset=utf-8"],
  "/compatibility": ["compatibility.html", "text/html; charset=utf-8"],
  "/advisor": ["advisor.html", "text/html; charset=utf-8"],
  "/partners": ["partners.html", "text/html; charset=utf-8"],
  "/resources": ["resources.html", "text/html; charset=utf-8"],
  "/guides": ["guides.html", "text/html; charset=utf-8"],
  "/guides/rebuild-trust-after-social-media-secrecy": ["guide-rebuild-trust-after-social-media-secrecy.html", "text/html; charset=utf-8"],
  "/guides/social-media-boundaries-checklist-couples": ["guide-social-media-boundaries-checklist-couples.html", "text/html; charset=utf-8"],
  "/guides/how-reverse-image-search-works": ["guide-how-reverse-image-search-works.html", "text/html; charset=utf-8"],
  "/guides/public-footprint-cleanup": ["guide-public-footprint-cleanup.html", "text/html; charset=utf-8"],
  "/guides/dating-app-data-exports-explained": ["guide-dating-app-data-exports-explained.html", "text/html; charset=utf-8"],
  "/guides/photo-similarity-vs-facial-recognition": ["guide-photo-similarity-vs-facial-recognition.html", "text/html; charset=utf-8"],
  "/guides/data-broker-removal-steps": ["guide-data-broker-removal-steps.html", "text/html; charset=utf-8"],
  "/guides/relationship-transparency-agreement": ["guide-relationship-transparency-agreement.html", "text/html; charset=utf-8"],
  "/guides/compatibility-communication": ["guide-compatibility-communication.html", "text/html; charset=utf-8"],
  "/guides/verify-a-photo-without-facial-recognition": ["guide-verify-a-photo-without-facial-recognition.html", "text/html; charset=utf-8"],
  "/app": ["app.html", "text/html; charset=utf-8"],
  "/admin": ["admin.html", "text/html; charset=utf-8"],
  "/icon.svg": ["icon.svg", "image/svg+xml"],
  "/favicon.ico": ["favicon.ico", "image/x-icon"],
  "/apple-touch-icon.png": ["apple-touch-icon.png", "image/png"],
  "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"],
  "/robots.txt": ["robots.txt", "text/plain; charset=utf-8"],
  "/sitemap.xml": ["sitemap.xml", "application/xml; charset=utf-8"],
  "/ads.txt": ["ads.txt", "text/plain; charset=utf-8"],
};

const pages = {};
for (const [route, [file, type]] of Object.entries(ROUTES)) {
  const path = join(root, "public", file);
  // Binary icons are also stored as .b64 text so they can be committed via
  // text-only tooling; the Worker serves the decoded bytes either way.
  const body = existsSync(path)
    ? readFileSync(path).toString("base64")
    : readFileSync(path + ".b64", "utf8").replace(/\s+/g, "");
  pages[route] = { body, type };
}

const srcPath = join(root, "src/index.ts");
const src = readFileSync(srcPath, "utf8");
const begin = "// BEGIN GENERATED PAGES (scripts/generate-pages.mjs — do not edit by hand)";
const end = "// END GENERATED PAGES";
const start = src.indexOf(begin);
const stop = src.indexOf(end);
if (start === -1 || stop === -1 || stop < start) {
  console.error("Generated-pages markers not found in src/index.ts");
  process.exit(1);
}
const block = `${begin}\nconst PAGES = ${JSON.stringify(pages)};\n`;
writeFileSync(srcPath, src.slice(0, start) + block + src.slice(stop));
console.log(`Wrote ${Object.keys(pages).length} embedded pages to src/index.ts`);
