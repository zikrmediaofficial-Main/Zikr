import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  getSourceAgentRunStatus,
  getSourceParserSkipReason,
  parseSourceItems,
} from "../../supabase/functions/source-verified-content-agent/parse-items";
import { createQuranFoundationClient } from "../../supabase/functions/source-verified-content-agent/quran-foundation";
import {
  authorizeSchedulerBearer,
  parseStrictBearerToken,
} from "../../supabase/functions/_shared/scheduler-auth";

const retrievedAt = "2026-11-14T00:00:00.000Z";
const sunnahPayload = {
  total: 23000,
  limit: 100,
  previous: null,
  next: 2,
  data: [
    {
      collection: "bukhari",
      hadithNumber: "1",
      hadith: [
        { lang: "en", body: "Actions are judged by intentions.", urn: 1 },
        { lang: "ar", body: "<p>إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ</p>", chapterNumber: "1", chapterTitle: "بدء الوحي", urn: 1 },
      ],
      grades: [{ graded_by: "Al-Albani", grade: "صحيح" }],
    },
    {
      collection: "muslim",
      hadithNumber: "2",
      hadith: [{ lang: "en", body: "A second hadith.", urn: 2 }],
      grades: [],
    },
  ],
};
const sunnahResult = parseSourceItems({ parser_key: "sunnah_api" }, sunnahPayload, retrievedAt);
assert.equal(getSourceParserSkipReason({ parser_key: "sunnah_api" }), null);
assert.equal(sunnahResult.kind, "items");
if (sunnahResult.kind === "items") {
  assert.equal(sunnahResult.items.length, 1, "only Arabic source text is queued");
  assert.equal(sunnahResult.items[0].externalId, "sunnah:bukhari:1");
  assert.equal(sunnahResult.items[0].sourceUrl, "https://sunnah.com/bukhari:1");
  assert.equal(sunnahResult.items[0].body, "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ");
  assert.deepEqual(sunnahResult.items[0].metadata.grades, [{ graded_by: "Al-Albani", grade: "صحيح" }]);
  assert.equal(sunnahResult.items[0].metadata.chapterTitle, "بدء الوحي");
}
assert.deepEqual(
  parseSourceItems({ parser_key: "sunnah_api" }, { data: "bad" }, retrievedAt),
  { kind: "skipped", reason: "invalid_provider_payload" },
);
assert.deepEqual(
  parseSourceItems({ parser_key: "sunnah_api" }, { data: [{ collection: "bukhari", hadithNumber: "1", hadith: [{ lang: "en", body: "English only" }] }] }, retrievedAt),
  { kind: "skipped", reason: "no_arabic_hadiths" },
);
assert.deepEqual(
  parseSourceItems({ parser_key: "sunnah_api" }, { data: [{ collection: "../evil", hadithNumber: "1", hadith: [{ lang: "ar", body: "unsafe ref" }] }] }, retrievedAt),
  { kind: "skipped", reason: "no_arabic_hadiths" },
);
const catalogResult = parseSourceItems(
  { parser_key: "alquran_cloud" },
  { data: { surahs: [{ number: 1, name: "Al-Fatiha" }] } },
  retrievedAt,
);
assert.deepEqual(
  catalogResult,
  { kind: "skipped", reason: "catalog_only_source" },
  "the Quran chapter catalog must be reported as intentionally skipped rather than a successful zero-item ingest",
);

assert.equal(getSourceParserSkipReason({ parser_key: "alquran_cloud" }), "catalog_only_source");
assert.equal(getSourceParserSkipReason({ parser_key: "quran_foundation_v4" }), null);
assert.equal(getSourceParserSkipReason({ parser_key: "sunnah_api" }), null, "the reviewed Sunnah.com parser is implemented");

const chaptersPayload = {
  chapters: [
    {
      id: 1,
      name_arabic: "الفَاتِحَة",
      name_simple: "Al-Fatihah",
      name_complex: "Al-Fātiḥah",
      revelation_place: "makkah",
      revelation_order: 5,
      verses_count: 7,
      bismillah_pre: false,
      pages: [1],
    },
    {
      id: 2,
      name_arabic: "البَقَرَة",
      name_simple: "Al-Baqarah",
      revelation_place: "madinah",
      revelation_order: 87,
      verses_count: 286,
      bismillah_pre: true,
      pages: [2, 3, 4, 5, 6],
    },
  ],
};
const parsedChapters = parseSourceItems(
  { parser_key: "quran_foundation_v4" },
  chaptersPayload,
  retrievedAt,
);
assert.equal(parsedChapters.kind, "items");
if (parsedChapters.kind === "items") {
  assert.equal(parsedChapters.items.length, 2);
  assert.equal(parsedChapters.items[0].externalId, "chapter-1");
  assert.equal(parsedChapters.items[0].title, "الفَاتِحَة — Al-Fatihah");
  assert.equal(parsedChapters.items[0].body, null, "chapter metadata must not be misrepresented as Quran text");
  assert.equal(parsedChapters.items[0].sourceUrl, "https://quran.com/1");
  assert.equal(parsedChapters.items[1].metadata.versesCount, 286);
  assert.equal(parsedChapters.items[0].metadata.retrievedAt, retrievedAt);
}
assert.throws(
  () => parseSourceItems({ parser_key: "quran_foundation_v4" }, { chapters: [] }, retrievedAt),
  /empty chapter catalog/,
);
assert.throws(
  () => parseSourceItems({ parser_key: "quran_foundation_v4" }, { data: [] }, retrievedAt),
  /unexpected shape/,
);

assert.equal(getSourceAgentRunStatus({ queued: 0, skipped: 0, failed: 0 }), "succeeded", "a due-source-free no-op remains successful");
assert.equal(getSourceAgentRunStatus({ queued: 0, skipped: 1, failed: 0 }), "partial", "an all-skipped run must not be reported as a full success");
assert.equal(getSourceAgentRunStatus({ queued: 2, skipped: 1, failed: 0 }), "partial", "a run that ingests some sources and skips others is partial");
assert.equal(getSourceAgentRunStatus({ queued: 0, skipped: 0, failed: 1 }), "failed", "a run with failures and no queued content is failed");
assert.equal(getSourceAgentRunStatus({ queued: 1, skipped: 0, failed: 1 }), "partial", "a run with both successful and failed sources is partial");

const schedulerSecret = "0123456789abcdef0123456789abcdef";
assert.equal(parseStrictBearerToken(`Bearer ${schedulerSecret}`), schedulerSecret);
assert.equal(parseStrictBearerToken(`bearer ${schedulerSecret}`), schedulerSecret);
for (const malformed of [
  null,
  "",
  schedulerSecret,
  "Basic " + schedulerSecret,
  "Bearer",
  "Bearer ",
  `Bearer ${schedulerSecret} extra`,
  `Bearer ${"a".repeat(257)}`,
]) {
  assert.equal(parseStrictBearerToken(malformed), null, "malformed or oversized scheduler credentials must be rejected before secret lookup");
}

let schedulerSecretReads = 0;
for (const malformed of [
  null,
  "",
  schedulerSecret,
  "Basic " + schedulerSecret,
  "Bearer",
  "Bearer ",
  `Bearer ${schedulerSecret} extra`,
  `Bearer ${"a".repeat(257)}`,
]) {
  assert.equal(
    await authorizeSchedulerBearer(malformed, async () => {
      schedulerSecretReads += 1;
      return schedulerSecret;
    }),
    false,
    "invalid Authorization syntax must be denied",
  );
}
assert.equal(schedulerSecretReads, 0, "invalid Authorization syntax must not invoke the service-role secret RPC");
assert.equal(
  await authorizeSchedulerBearer(`Bearer ${schedulerSecret}`, async () => {
    schedulerSecretReads += 1;
    return schedulerSecret;
  }),
  true,
  "the canonical pg_cron Bearer credential must remain accepted",
);
assert.equal(schedulerSecretReads, 1);
assert.equal(
  await authorizeSchedulerBearer(`Bearer ${schedulerSecret}`, async () => null),
  false,
  "missing database secret must fail closed",
);

const agentSource = stripComments(readFileSync("supabase/functions/source-verified-content-agent/index.ts", "utf8"));
const quranClientSource = stripComments(readFileSync("supabase/functions/source-verified-content-agent/quran-foundation.ts", "utf8"));
const parserPreflightIndex = agentSource.indexOf("getSourceParserSkipReason(source)");
const externalFetchIndex = agentSource.indexOf("fetchProviderJson(resolveFetchUrl(source)");
assert.ok(parserPreflightIndex >= 0 && parserPreflightIndex < externalFetchIndex, "unsupported/catalog-only providers must be skipped before any network request");
assert.match(agentSource, /redirect:\s*"error"/, "provider fetches must not follow unreviewed redirects");
assert.match(agentSource, /signal:\s*AbortSignal\.timeout\(10_000\)/, "provider fetches must have a bounded timeout");
assert.match(agentSource, /getSourceAgentRunStatus\(summary\)/, "skipped sources must affect the persisted run status");
assert.match(agentSource, /ok:\s*summary\.failed === 0 && summary\.skipped === 0/, "skipped sources must not produce a successful top-level response");

const preflightHandlerIndex = agentSource.indexOf("async function handleQuranFoundationPreflight");
const preflightCallIndex = agentSource.indexOf("await handleQuranFoundationPreflight(request)");
const runLedgerInsertIndex = agentSource.indexOf('.insert({ started_at: startedAt, status: "running" })');
assert.ok(preflightHandlerIndex >= 0 && preflightHandlerIndex < preflightCallIndex && preflightCallIndex < runLedgerInsertIndex,
  "the Prelive preflight must run before creating a run ledger row");
assert.match(agentSource, /body.mode !== "qf_content_preflight"/,
  "the readiness probe must be an explicit authenticated mode");
assert.match(agentSource, /body.mode !== "qf_ingest_fatiha_pilot"/,
  "the controlled pilot must be an explicit authenticated mode");
assert.match(agentSource, /qf_ingest_fatiha_pilot/,
  "the pilot path must create a separately auditable review-only batch");
assert.ok(agentSource.includes('const expectedEnvironment = mode === "qf_preflight" ? "prelive" : "production"'),
  "each smoke mode must be bound to its matching environment");
assert.match(agentSource, /environment !== expectedEnvironment/,
  "the smoke handler must reject credentials configured for the wrong environment");
assert.match(agentSource, /environment: expectedEnvironment/,
  "the smoke response must report the environment actually tested");
assert.match(agentSource, /databaseWrites: 0/, "readiness checks must not write to the database");
assert.match(agentSource, /status: "pending"/, "the pilot must stage items for editorial review only");
assert.match(agentSource, /publishingPerformed: false/, "the pilot must never publish content");
assert.match(agentSource, /source.enabled !== false/, "manual ingestion must require the QF source to remain disabled");
assert.match(quranClientSource, /content.tafsirs.read/, "tafsir reads must use the dedicated Quran Foundation scope");
assert.match(quranClientSource, /content.quran.read/, "Quran text reads must use the dedicated Quran Foundation scope");
assert.match(agentSource, /createQuranFoundationClient/, "the source agent must use the server-side OAuth client");
assert.match(agentSource, /databaseWrites: 0/, "the preflight endpoint must not write to the review queue");
assert.match(agentSource, /createQuranFoundationClient/, "the source agent must use the server-side OAuth client");
assert.match(agentSource, /QF_CLIENT_ID/);
assert.match(agentSource, /QF_CLIENT_SECRET/);
const quranFoundationBranch = agentSource.indexOf('if (source.parser_key === "quran_foundation_v4")');
const genericProviderBranch = agentSource.indexOf("} else {", quranFoundationBranch);
const legacyBearerHeader = agentSource.indexOf('headers.set("Authorization", `Bearer ${key}`)');
assert.ok(quranFoundationBranch >= 0 && genericProviderBranch > quranFoundationBranch && legacyBearerHeader > genericProviderBranch,
  "the legacy Bearer API-key scheme must remain outside the Quran Foundation OAuth branch");

const scopedRequests: Array<{ url: string; init?: RequestInit }> = [];
const scopedFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  scopedRequests.push({ url, init });
  if (url.endsWith("/oauth2/token")) {
    const scope = new URLSearchParams(String(init?.body ?? "")).get("scope");
    return new Response(JSON.stringify({
      access_token: `scoped-token-${scope}`,
      expires_in: 3600,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.includes("/resources/tafsirs")) {
    return new Response(JSON.stringify({ tafsirs: [{ id: 151, name: "Tafsir al-Muyassar", slug: "ar-tafsir-al-muyassar" }] }), { status: 200 });
  }
  if (url.includes("/tafsirs/151/by_chapter/1")) {
    return new Response(JSON.stringify({ tafsirs: [{ id: 1, verse_key: "1:1", text: "test tafsir" }] }), { status: 200 });
  }
  if (url.includes("/verses/by_chapter/1")) {
    return new Response(JSON.stringify({ verses: [{ id: 1, chapter_id: 1, verse_number: 1, verse_key: "1:1", text_uthmani: "بِسْمِ اللَّهِ" }] }), { status: 200 });
  }
  return new Response(JSON.stringify({ chapters: chaptersPayload.chapters }), { status: 200 });
};
const scopedClient = createQuranFoundationClient({
  clientId: "test-client",
  clientSecret: "test-secret",
  environment: "production",
  fetchImpl: scopedFetch,
});
await scopedClient.fetchVersesByChapter(1, 1, 50);
await scopedClient.fetchTafsirResources("ar");
await scopedClient.fetchTafsirsByChapter(151, 1, 1, 50);
const scopedTokenBodies = scopedRequests
  .filter(request => request.url.endsWith("/oauth2/token"))
  .map(request => String(request.init?.body));
assert.ok(scopedTokenBodies.some(body => body.includes("scope=content.quran.read")));
assert.ok(scopedTokenBodies.some(body => body.includes("scope=content.tafsirs.read")));
assert.equal(scopedRequests.filter(request => request.url.endsWith("/oauth2/token")).length, 2,
  "Quran and tafsir should each cache a token for their own scope");
assert.ok(scopedRequests.some(request => request.url.includes("/content/api/v4/verses/by_chapter/1")));
assert.ok(scopedRequests.some(request => request.url.includes("/content/api/v4/resources/tafsirs?language=ar")));
assert.ok(scopedRequests.some(request => request.url.includes("/content/api/v4/tafsirs/151/by_chapter/1")));
await assert.rejects(() => scopedClient.fetchVersesByChapter(115), /between 1 and 114/);
await assert.rejects(() => scopedClient.fetchTafsirsByChapter(151, 1, 1, 51), /between 1 and 50/);

const qfRequests: Array<{ url: string; init?: RequestInit }> = [];
let tokenIssueCount = 0;
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  qfRequests.push({ url, init });
  if (url.endsWith("/oauth2/token")) {
    tokenIssueCount += 1;
    return new Response(JSON.stringify({
      access_token: `test-token-${tokenIssueCount}`,
      token_type: "bearer",
      expires_in: 3600,
      scope: "content.quran.read",
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response(JSON.stringify({ chapters: chaptersPayload.chapters }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
const qfClient = createQuranFoundationClient({
  clientId: "test-client",
  clientSecret: "test-secret",
  environment: "prelive",
  fetchImpl: fakeFetch,
});
await qfClient.fetchChapters();
await qfClient.fetchChapters();
assert.equal(tokenIssueCount, 1, "a valid Quran scope token must be cached across content requests");
assert.equal(
  qfRequests[0].url,
  "https://prelive-oauth2.quran.foundation/oauth2/token",
  "prelive credentials must only be sent to the prelive OAuth host",
);
assert.equal(
  qfRequests[1].url,
  "https://apis-prelive.quran.foundation/content/api/v4/chapters",
  "prelive token must only be sent to the prelive API host",
);
const tokenRequestBody = String(qfRequests[0].init?.body);
assert.match(tokenRequestBody, /grant_type=client_credentials/);
assert.match(tokenRequestBody, /scope=content.quran.read/);
const tokenAuthHeader = new Headers(qfRequests[0].init?.headers).get("Authorization");
assert.equal(tokenAuthHeader, `Basic ${btoa("test-client:test-secret")}`);
const apiHeaders = new Headers(qfRequests[1].init?.headers);
assert.equal(apiHeaders.get("x-auth-token"), "test-token-1");
assert.equal(apiHeaders.get("x-client-id"), "test-client");

let retryTokenCount = 0;
let apiAttemptCount = 0;
const retryFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.endsWith("/oauth2/token")) {
    retryTokenCount += 1;
    return new Response(JSON.stringify({
      access_token: `retry-token-${retryTokenCount}`,
      expires_in: 3600,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  apiAttemptCount += 1;
  if (apiAttemptCount === 1) return new Response("unauthorized", { status: 401 });
  return new Response(JSON.stringify({ chapters: chaptersPayload.chapters }), { status: 200 });
};
const retryClient = createQuranFoundationClient({
  clientId: "test-client",
  clientSecret: "test-secret",
  environment: "prelive",
  fetchImpl: retryFetch,
});
await retryClient.fetchChapters();
assert.equal(retryTokenCount, 2, "a 401 must re-request the token once");
assert.equal(apiAttemptCount, 2, "a 401 must retry the content request once");

let scopeAttemptCount = 0;
const legacyScopeFetch: typeof fetch = async (input) => {
  if (String(input).endsWith("/oauth2/token")) {
    scopeAttemptCount += 1;
    if (scopeAttemptCount === 1) {
      return new Response(JSON.stringify({ error: "invalid_scope" }), { status: 400 });
    }
    return new Response(JSON.stringify({ access_token: "legacy-scope-token", expires_in: 3600 }), { status: 200 });
  }
  return new Response(JSON.stringify({ chapters: chaptersPayload.chapters }), { status: 200 });
};
const legacyScopeClient = createQuranFoundationClient({
  clientId: "legacy-client",
  clientSecret: "legacy-secret",
  environment: "prelive",
  fetchImpl: legacyScopeFetch,
});
await legacyScopeClient.fetchChapters();
assert.equal(scopeAttemptCount, 2, "legacy clients with the content scope must be supported only after explicit invalid_scope");

assert.throws(
  () => createQuranFoundationClient({
    clientId: "test-client",
    clientSecret: "test-secret",
    environment: "production-like",
    fetchImpl: fakeFetch,
  }),
  /QF_ENV must be 'prelive' or 'production'/,
);

console.log("Source-agent parser, Quran Foundation OAuth/cache/retry, fetch safety, and scheduler-auth tests passed.");

const prayerWorkerSource = stripComments(readFileSync("supabase/functions/prayer-notification-worker/index.ts", "utf8"));
const prayerWorkerAuthStart = prayerWorkerSource.indexOf("const supplied = parseSchedulerBearerToken(");
const prayerWorkerSecretRead = prayerWorkerSource.indexOf('supabase.rpc("get_push_scheduler_secret")', prayerWorkerAuthStart);
const prayerWorkerWorkStart = prayerWorkerSource.indexOf("const now = new Date()", prayerWorkerAuthStart);
assert.ok(prayerWorkerAuthStart >= 0, "the prayer notification worker must parse its strict Bearer token with the bounded scheduler-auth helper");
assert.ok(prayerWorkerAuthStart < prayerWorkerSecretRead && prayerWorkerSecretRead < prayerWorkerWorkStart,
  "the worker must reject malformed Bearer headers before reading the secret and before scheduling or delivering notifications");
assert.match(prayerWorkerSource, /constantTimeEqual\(supplied, expected\.data\)/,
  "the worker must compare a syntactically valid token with the stored secret using its constant-time comparison");
