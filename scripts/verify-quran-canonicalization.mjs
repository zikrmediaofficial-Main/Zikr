#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";

const failures = [];

function read(path) {
  if (!existsSync(path)) {
    failures.push(`missing required Quran canonicalization file: ${path}`);
    return "";
  }
  return readFileSync(path, "utf8");
}

const localVerifier = read("scripts/verify-local-quran.mjs");
if (!localVerifier.includes("6236")) failures.push("local Quran verifier must enforce the 6236-ayah corpus size");
if (!localVerifier.includes("pages 1..604")) failures.push("local Quran verifier must enforce the 604-page Mushaf mapping");

const server = read("src/features/quran/services/quran-server.ts");
for (const token of ["loadLocalQuranCorpus", "getSurahFromDb", "getAyahFromDb", "getRecitersFromDb"]) {
  if (!server.includes(token)) failures.push(`quran-server.ts missing canonical server operation: ${token}`);
}

const catalog = read("src/features/quran/components/quran-catalog-page.tsx");
if (!catalog.includes("getAllSurahsFromDb")) failures.push("public Quran catalog must use quran-server");

// The surah reader is retired and its route is removed: /quran/{surah} is answered by
// public/_redirects at the asset layer, before the Worker runs, and
// scripts/tests/surah-redirects-contract.test.mjs is the guard for that file. A page that came
// back here would read Quran text on the Worker again, which is what 1102 was.
if (existsSync("src/app/(ar)/quran/[surah]/page.tsx")) {
  failures.push("the retired surah route must stay removed; public/_redirects answers /quran/{surah}");
}

const ayahPage = read("src/app/(ar)/quran/[surah]/[ayah]/page.tsx");
if (!ayahPage.includes("getAyahFromDb")) failures.push("public ayah page must use quran-server");

const audioApi = read("src/app/api/quran/audio/route.ts");
if (!audioApi.includes("getQuranAudioFromDb")) failures.push("Quran audio API must use quran-server");

const recitersApi = read("src/app/api/quran/reciters/route.ts");
if (!recitersApi.includes("getRecitersFromDb")) failures.push("Quran reciters API must use quran-server");
if (!recitersApi.includes("getFallbackReciters")) failures.push("Quran reciters API must have a cold fallback");

const client = read("src/features/quran/services/quran-client.ts");
if (!client.includes("/api/quran/reciters")) failures.push("client reciter service must use the canonical API");

for (const path of [
  "src/features/quran/components/audio-player.tsx",
  "src/app/(ar)/reciters/page.tsx",
  "src/app/(ar)/reciters/[slug]/page.tsx",
]) {
  const content = read(path);
  if (!content.includes("quran-client")) {
    failures.push(`${path} must consume reciters through quran-client`);
  }
  if (content.includes('from "@/features/quran/services/quran"') || content.includes("from '@/features/quran/services/quran'")) {
    failures.push(`${path} must not import the direct Supabase Quran client service`);
  }
}

const videoSources = read("src/features/videos/services/video-sources.ts");
for (const token of [
  "QURAN_VIDEO_RECITER_CODE",
  "QURAN_AYAH_AUDIO_RECITER_CODE",
  "QURAN_VIDEO_RECITER_CODE !== QURAN_AYAH_AUDIO_RECITER_CODE",
  "/rest/v1/quran_audio",
  "audioRow?.audio_url",
  "QURAN_BASE",
]) {
  if (!videoSources.includes(token)) failures.push("Quran video source missing human-recitation alignment contract: " + token);
}
const videoWorker = read("scripts/jobs/template-video-automation.ts");
for (const token of [
  "QURAN_AYAH_AUDIO_BASE_URL",
  "getVerifiedQuranAyahAudioUrl",
  "category === \"quran\" && !audioUrl",
  "verified human recitation audio is unavailable",
]) {
  if (!videoWorker.includes(token)) failures.push("Video worker missing Quran recitation safety contract: " + token);
}
if (videoWorker.includes('category === "quran" ? "arabic_tts_narration"')) {
  failures.push("Quran video must never classify generated TTS as its narration source");
}

// The spiritual companion reads Quran text from the canonical corpus, and it does not carry a
// second verse path that runs when the first one finds nothing.
//
// This used to require the literal symbol searchLocalQuran in retriever.ts. That symbol was the
// companion's *fallback* verse path, and commit 48e8fb55b removed it on purpose: the fallback ran
// because another path found nothing, so a battle question left with verses about grief. The
// primary path is retrieveQuranByQuestion, which searches the canonical quran_ayahs table on its
// normalized search column with every content word of the question. The requirement was always
// the corpus, not the symbol, so it is asserted on the corpus.
const retriever = read("src/features/spiritual-ai/services/retriever.ts");
if (!retriever.includes("retrieveQuranByQuestion")) {
  failures.push("Spiritual AI Quran retrieval must run through retrieveQuranByQuestion");
}
if (!retriever.includes("/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&searchable_normalized=fts.")) {
  failures.push("Spiritual AI Quran retrieval must read the canonical quran_ayahs corpus on its normalized search column");
}
if (retriever.includes("retrieveFallbackQuran")) {
  failures.push("Spiritual AI Quran retrieval must not add a second verse path that runs when the first finds nothing");
}
// Site search reads Quran verses from the canonical corpus too, and for the same reason the
// assertion above is on the corpus rather than on a symbol. searchLocalQuran is now reached only
// by a deployment with no index configured, through a module search.ts imports dynamically, so
// requiring the symbol in search.ts was requiring an implementation shape: it went red on a
// change whose whole point was to stop the route loading the corpus on a cold isolate.
//
// What has to hold is that whichever path answers, the verses come from the canonical corpus and
// there is no third copy of Quran text in the search tree. The indexed path reads
// public.quran_ayahs inside the database through search_public_content, and that function is
// checked here too: an index that stopped reading the canonical table would otherwise satisfy
// "search answers from the index" while serving verses from nowhere.
const siteSearch = read("src/features/search/services/search.ts");
const legacySearch = read("src/features/search/services/legacy-search.ts");
const siteSearchText = siteSearch + "\n" + legacySearch;
const searchReadsIndex = siteSearch.includes("search_public_content");
const searchReadsLocalCorpus =
  siteSearchText.includes("searchLocalQuran") &&
  siteSearchText.includes("@/features/quran/services/quran-server");
if (!searchReadsIndex && !searchReadsLocalCorpus) {
  failures.push(
    "site search must read Quran verses from the canonical corpus: through search_public_content or through the bundled quran-server",
  );
}
if (legacySearch.includes("searchQuran(")) {
  failures.push("site search must not add a direct-database verse path that bypasses quran-server");
}
const indexedSearch = read("supabase/migrations/20261030090000_article_tags_and_english_search.sql");
// The table name is matched with its FROM clause: a bare substring check passes on a mangled
// name such as public.quran_ayahs_unused, which is how the first version of this line failed its
// own negative test.
if (siteSearch.includes("search_public_content") && !/\bFROM\s+public\.quran_ayahs\b/.test(indexedSearch)) {
  failures.push("search_public_content must read Quran verses from the canonical quran_ayahs table");
}

const legacyConsumers = [
  "src/app/(ar)/reciters/page.tsx",
  "src/app/(ar)/reciters/[slug]/page.tsx",
  "src/features/quran/components/audio-player.tsx",
  "src/features/spiritual-ai/services/retriever.ts",
];
for (const path of legacyConsumers) {
  const content = read(path);
  if (content.includes("getReciters(") && !content.includes("getQuranReciters(")) {
    failures.push(`${path} still calls the legacy getReciters() path`);
  }
  if (content.includes("searchQuran(")) {
    failures.push(`${path} still calls the legacy direct-database searchQuran() path`);
  }
}

if (failures.length) {
  console.error("QURAN_CANONICALIZATION_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log("✅ Phase 8 Quran canonicalization checks passed");
