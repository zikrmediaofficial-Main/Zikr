#!/usr/bin/env node
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import assert from "node:assert/strict";

const deploymentUrl = process.env.DEPLOYMENT_URL?.trim();
const canonicalUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.SITE_URL?.trim();
const baseUrl = (deploymentUrl || canonicalUrl || "").replace(/\/+$/, "");
assert.ok(baseUrl, "DEPLOYMENT_URL, NEXT_PUBLIC_SITE_URL, or SITE_URL is required");
const parsedBaseUrl = new URL(baseUrl);
assert.equal(parsedBaseUrl.protocol, "https:", "Production smoke must use HTTPS");
const allowedOrigins = new Set([parsedBaseUrl.origin]);
if (canonicalUrl) {
  const parsedCanonicalUrl = new URL(canonicalUrl);
  assert.equal(parsedCanonicalUrl.protocol, "https:", "Canonical production URL must use HTTPS");
  allowedOrigins.add(parsedCanonicalUrl.origin);
}

const PUBLIC_ROUTES = [
  "/about",
  "/contact",
  "/editorial-policy",
  "/faq",
  "/privacy",
  "/terms",
  "/quran",
  "/hadith",
  "/adhkar",
  "/dua",
  "/duas",
  "/stories",
  "/prophets",
  "/companions",
  "/scholars",
  "/battles",
  "/battles/conquests",
  "/library/knowledge",
  "/videos",
  "/audio",
  "/radio",
  "/reciters",
  "/tawasheeh/poetry",
  "/wird/memorization",
  "/kids",
  "/prayer-times",
  "/qibla",
  "/spiritual-ai",
  "/tafsir",
  "/tasbeeh",
  "/tawasheeh",
  "/wird",
  "/zakat",
  "/youtube",
  "/search",
  "/sections",
  "/knowledge",
  "/library",
];

const KIDS_GAME_SLUGS = [
  "zikr-runner",
  "zikr-memory",
  "wudu-challenge",
  "verse-puzzle",
  "zikr-quiz",
  "mosque-adventure",
  "zikr-road",
  "zikr-jump",
  "good-deeds",
  "hilal-fly",
  "mosque-cleanup",
  "letter-lab",
  "zikr-coloring",
  "alexandria-taxi",
];

const CORE_CHECKS = [
  { path: "/", label: "homepage", expectedMain: /ذِكر/i },
  { path: "/quran", label: "Quran page", expectedMain: /القرآن/i, expectedContent: /الفاتحة.*الناس/ },
  { path: "/prayer-times", label: "prayer times page", expectedMain: /مواقيت/i },
  { path: "/kids", label: "kids page", expectedMain: /نتعلم|الأطفال|الاطفال/i },
  { path: "/kids/games", label: "kids games catalogue route metadata", expected: /<title[^>]*>[^<]*الألعاب[^<]*<\/title>/i },
  { path: "/kids/videos", label: "kids video library", expectedMain: /قصص فيديو مخصصة للأطفال|Stories made for young viewers/i },
  { path: "/data-deletion", label: "Facebook data deletion instructions", expectedMain: /حذف بيانات المستخدم.*إرسال طلب حذف البيانات/i },
  { path: "/library/how-to-read-hadith-carefully", label: "short published article detail", minMainText: 35 },
  {
    path: "/en/library/how-to-read-hadith-carefully",
    label: "English-locale article renders a real translation or the Arabic fallback",
    minMainText: 35,
    // This slug has a complete English translation, so the notice is not shown;
    // a genuinely untranslated article shows the notice and the Arabic body.
    expectedContent: /English translation is not available yet|When displaying a Hadith in a digital interface/,
  },
];

const ROUTE_CHECKS = PUBLIC_ROUTES
  .filter((path) => !CORE_CHECKS.some((core) => core.path === path))
  .map((path) => ({ path, label: `public section ${path}`, minMainText: 35 }));

// Test all individual game pages and their live content endpoints rather than
// only checking the general kids landing page. This catches missing game slugs,
// incomplete database seeds, and broken game metadata before release.
const QURAN_CATALOG_API_CHECK = {
  path: "/api/quran/surahs",
  label: "canonical Quran catalog API",
  expectedJson: (payload) =>
    Array.isArray(payload) &&
    payload.length === 114 &&
    payload[0]?.id === 1 &&
    payload[113]?.id === 114 &&
    payload.every(
      (surah, index) =>
        surah?.id === index + 1 &&
        typeof surah.name_ar === "string" &&
        surah.name_ar.length > 0 &&
        Number.isInteger(surah.ayahs_count) &&
        surah.ayahs_count > 0,
    ),
};

const KIDS_GAME_PAGE_CHECKS = KIDS_GAME_SLUGS.map((slug) => ({
  path: `/kids/${slug}`,
  label: `kids game page ${slug}`,
  minMainText: 35,
}));

const KIDS_GAME_API_CHECKS = KIDS_GAME_SLUGS.map((slug) => ({
  path: `/api/kids/content/${slug}`,
  label: `kids game content API ${slug}`,
  expectedJson: (payload) =>
    Boolean(payload) &&
    payload.slug === slug &&
    payload.type === "game" &&
    payload.metadata?.gameId === slug,
}));

const ASSET_CHECKS = [
  { path: "/data-deletion.html", label: "static Facebook data deletion page", expected: /حذف بيانات المستخدم[\s\S]*إرسال طلب حذف البيانات/i },
  { path: "/robots.txt", label: "robots.txt", expected: /Sitemap:/i },
  { path: "/sitemap.xml", label: "sitemap.xml", expected: /<urlset/i },
  { path: "/sitemap-index.xml", label: "sitemap index", expected: /<sitemapindex/i },
];

const configuredIosAppId = process.env.IOS_ASSOCIATED_DOMAIN_APP_ID?.trim() ?? "";
if (!configuredIosAppId) {
  console.warn("WARN iOS Universal Links check skipped: the production website may be released without the optional Apple Team ID; configure IOS_ASSOCIATED_DOMAIN_APP_ID before enabling iOS Universal Links.");
}

const ASSOCIATION_CHECKS = [
  ...(configuredIosAppId
    ? [{
        path: "/.well-known/apple-app-site-association",
        label: "iOS Universal Links and web credentials association",
        expectedJson: (payload) => {
          const appIds = (payload?.applinks?.details ?? []).flatMap((detail) =>
            Array.isArray(detail?.appIDs) ? detail.appIDs : [],
          );
          const webCredentials = Array.isArray(payload?.webcredentials?.apps)
            ? payload.webcredentials.apps
            : [];
          return appIds.includes(configuredIosAppId) && webCredentials.includes(configuredIosAppId);
        },
      }]
    : []),
  {
    path: "/.well-known/assetlinks.json",
    label: "Android App Links signing association",
    expectedJson: (payload) =>
      Array.isArray(payload) &&
      payload.some((entry) =>
        Array.isArray(entry?.relation) &&
        entry.relation.includes("delegate_permission/common.handle_all_urls") &&
        entry?.target?.namespace === "android_app" &&
        entry?.target?.package_name === "com.zikr.app" &&
        Array.isArray(entry?.target?.sha256_cert_fingerprints) &&
        entry.target.sha256_cert_fingerprints.some(
          (fingerprint) => typeof fingerprint === "string" && /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/i.test(fingerprint),
        ),
      ),
  },
];

const checks = [
  ...CORE_CHECKS,
  ...ROUTE_CHECKS,
  ...KIDS_GAME_PAGE_CHECKS,
  QURAN_CATALOG_API_CHECK,
  ...KIDS_GAME_API_CHECKS,
  ...ASSET_CHECKS,
  ...ASSOCIATION_CHECKS,
];

// The dua detail checks resolve their slug from the live catalog instead of pinning one.
// Measured 21 December 2026: the pinned slug zikr-dua-expansion-14 was retired by
// supabase/migrations/20261213120000_duas_transmitted_and_composed.sql ("folded into
// zikr-dua-expansion-01", published=false), so both checks answered HTTP 404 and every
// release went red on content the site was right to stop serving. The requirement is that a
// SHORT published dua still renders in both locales, whichever row currently carries it.
async function resolveShortPublishedDuaSlug() {
  const url = `${baseUrl}/api/duas`;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": "ZIKR-Production-Smoke/1.0" },
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const rows = (Array.isArray(payload) ? payload : []).filter(
        (row) =>
          row &&
          row.published !== false &&
          typeof row.slug === "string" &&
          row.slug.trim().length > 0 &&
          typeof row.text_ar === "string" &&
          row.text_ar.trim().length >= 10,
      );
      rows.sort((left, right) => left.text_ar.trim().length - right.text_ar.trim().length);
      return rows[0]?.slug ?? null;
    } catch (error) {
      if (attempt === 3) {
        console.error(
          `WARN could not resolve a short published dua from ${url}: ${error instanceof Error ? error.message : String(error)}`,
        );
      } else {
        await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
      }
    }
  }
  return null;
}

const shortDuaSlug = await resolveShortPublishedDuaSlug();
if (shortDuaSlug) {
  checks.push(
    { path: `/dua/${shortDuaSlug}`, label: `short published dua detail (${shortDuaSlug})`, minMainText: 35 },
    // The page locale comes from the URL, not the cookie, so the English rendering is
    // asserted on the English route itself.
    { path: `/en/dua/${shortDuaSlug}`, label: `English-locale published dua remains readable (${shortDuaSlug})`, minMainText: 35 },
  );
} else {
  // Never a silent skip: a catalog that cannot name one published dua is a failure of its own.
  checks.push({
    path: "/api/duas",
    label: "short published dua detail: the catalog named no published dua with a short body",
    expectedJson: () => false,
  });
}

function extractText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|#x27);/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mainTextFrom(html) {
  const withoutNonContent = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  // Next.js can stream Suspense fallbacks as the first <main>, then emit the
  // actual route content in hidden stream segments outside that main block.
  const mainTexts = [...withoutNonContent.matchAll(/<main\b[^>]*>([\s\S]*?)<\/main>/gi)]
    .map((match) => extractText(match[1]))
    .sort((left, right) => right.length - left.length);
  const isLoadingShell = (text) =>
    /^(?:جاري التحميل(?:\.\.\.)?|loading(?:\.\.\.)?)$/i.test(text.trim()) ||
    /جاري تحميل المحتوى القرآني/i.test(text);
  const renderedMainTexts = mainTexts.filter((text) => text.length >= 35 && !isLoadingShell(text));
  if (renderedMainTexts.length) {
    return renderedMainTexts.join(" ");
  }
  // When all main blocks are temporary loading shells, fall back to the HTML
  // outside scripts/styles so completed streamed segments still count as route content.
  return extractText(withoutNonContent);
}
async function checkEndpoint(check) {
  const url = `${baseUrl}${check.path}`;
  let last = "no response";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": "ZIKR-Production-Smoke/1.0", ...(check.headers ?? {}) },
        signal: AbortSignal.timeout(20_000),
      });
      const body = await response.text();
      const finalUrl = new URL(response.url || url);
      last = `HTTP ${response.status}`;
      if (finalUrl.protocol !== "https:" || !allowedOrigins.has(finalUrl.origin)) {
        last = `HTTP ${response.status} but final response origin ${finalUrl.origin} is not a verified deployment/canonical origin`;
      } else if (response.status === 200) {
        let jsonPayload;
        if (check.expectedJson) {
          try {
            jsonPayload = JSON.parse(body);
          } catch {
            jsonPayload = undefined;
          }
        }

        // A route can stream a skeleton into <main> and render the real copy just outside
        // it, so the pattern is checked against the visible document text as well. Scripts
        // and styles are stripped, so JSON-LD metadata never satisfies a content check.
        if (
          check.expectedMain &&
          !check.expectedMain.test(mainTextFrom(body)) &&
          !check.expectedMain.test(extractText(body))
        ) {
          last = "HTTP 200 but expected visible main-content pattern was missing";
        } else if (check.expectedContent && !check.expectedContent.test(extractText(body))) {
          last = "HTTP 200 but expected rendered content was missing (a loading shell alone does not pass)";
        } else if (check.expectedJson && (!jsonPayload || !check.expectedJson(jsonPayload))) {
          last = "HTTP 200 but JSON payload did not satisfy the expected route/content contract";
        } else if (check.expected && !check.expected.test(body)) {
          last = "HTTP 200 but expected document pattern was missing";
        } else if (check.minMainText && mainTextFrom(body).length < check.minMainText) {
          last = `HTTP 200 but rendered main content was too short (${mainTextFrom(body).length} chars)`;
        } else {
          console.log(`PASS ${check.label} -> ${url}`);
          return null;
        }
      } else {
        last += body ? `: ${body.replace(/\s+/g, " ").slice(0, 100)}` : "";
      }
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
  }
  return `FAIL ${check.label} -> ${url}: ${last}`;
}

const failures = [];
let nextIndex = 0;
const workerCount = Math.min(4, checks.length);
await Promise.all(
  Array.from({ length: workerCount }, async () => {
    while (nextIndex < checks.length) {
      const index = nextIndex++;
      const failure = await checkEndpoint(checks[index]);
      if (failure) {
        failures.push(failure);
        console.error(failure);
      }
    }
  }),
);

if (failures.length) {
  console.error(`Production smoke failed: ${failures.length}/${checks.length} checks failed.`);
  process.exit(1);
}

console.log(`✅ Production smoke passed for ${checks.length} routes/assets on ${baseUrl}`);
