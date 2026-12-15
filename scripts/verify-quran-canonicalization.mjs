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

// The Quran video source recites the bundled CC0 chapter file. It used to pick a per-ayah file
// from a CDN, and this block used to require the reciter-alignment machinery that came with it -
// two reciter codes that had to match, a quran_audio row lookup, and an audio_url read. That path
// is gone, and the tokens below are the ones that carried it: requiring them would pin the code to
// the source the rights record rejects, and requiring them to be absent is what keeps it gone.
const videoSources = read("src/features/videos/services/video-sources.ts");
if (!videoSources.includes("bundledQuranAudioUrl")) {
  failures.push("Quran video source must resolve its audio through the bundled CC0 chapter file");
}
if (!videoSources.includes("BUNDLED_QURAN_RECITER")) {
  failures.push("Quran video source must credit the bundled recitation's reciter");
}
for (const token of [
  "QURAN_VIDEO_RECITER_CODE",
  "QURAN_AYAH_AUDIO_RECITER_CODE",
  "/rest/v1/quran_audio",
  "audioRow?.audio_url",
]) {
  if (videoSources.includes(token)) {
    failures.push("Quran video source must not read per-ayah CDN audio again: " + token);
  }
}
const videoWorker = read("scripts/jobs/template-video-automation.ts");
for (const token of [
  "getVerifiedQuranAyahAudioUrl",
  "category === \"quran\" && !audioUrl",
  "verified human recitation audio is unavailable",
]) {
  if (!videoWorker.includes(token)) failures.push("Video worker missing Quran recitation safety contract: " + token);
}
// No base URL for a per-ayah CDN may survive in the worker: the only audio it may attach is the
// chapter file from the checkout, and a base URL is how the other one came back last time.
if (videoWorker.includes("verses.quran.com") || videoWorker.includes("mirrors.quranicaudio.com")) {
  failures.push("Video worker must not build per-ayah CDN audio URLs for a Quran render");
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
const siteSearch = read("src/features/search/services/search.ts");
if (!siteSearch.includes("searchLocalQuran")) {
  failures.push("site search must read Quran verses through the canonical quran-server corpus");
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
