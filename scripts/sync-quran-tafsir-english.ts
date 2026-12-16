/**
 * Keeps the English Al-Mukhtasar tafsir current with the edition it came from.
 *
 * The permission from IslamHouse.com / QuranEnc.com (13 Dec 2026) includes one condition
 * that cannot be met by hand: "The embedded copy is updated from QuranEnc with each new
 * release of the app." A copy that is refreshed when somebody remembers is a copy that
 * drifts, so this runs on a schedule (see .github/workflows/quran-tafsir-en-sync.yml) and
 * does nothing at all unless the upstream edition version changed.
 *
 * What it does when the version changed:
 *   1. fetches every passage of the English edition and expands each one in full onto every
 *      ayah it covers, which is the grouped form the permission allows;
 *   2. stores the result in quran_tafsir_english_import, never in the live column;
 *   3. records the new version, release date and a checksum of the whole text;
 *   4. only if this edition is already published, copies it into quran_tafsir in one
 *      statement through publish_quran_tafsir_english, which stamps the version and the
 *      source on every row so the attribution travels with the text.
 *
 * Until the attribution question with the rights holder is settled, the edition row is
 * published=false, so a refresh updates the staged copy and leaves every page as it is.
 *
 * Run with: pnpm sync:quran-tafsir:en
 */
import { createHash } from "node:crypto";

import { assertCanonicalSupabaseProjectUrl } from "./lib/canonical-supabase-project.mjs";

const EDITION_KEY = "en_al_mukhtasar";
const EDITION_NAME = "Al-Mukhtasar in Interpreting the Noble Quran (English)";
const RESOURCE_ID = 171;
const RESOURCE_PAGE = "https://qul.tarteel.ai/resources/tafsir/english-al-mukhtasar";
const API_BASE = "https://qul.tarteel.ai/api/v1/tafsirs";
const SOURCE_NAME = "QuranEnc.com";
const SOURCE_URL = "https://quranenc.com";
const EXPECTED_AYAHS = 6236;
const CHUNK = 200;
const REQUEST_TIMEOUT_MS = 30_000;

type SurahRow = { id: number; ayahs_count: number };
type Passage = { id: number; verses: string[]; text: string };
type EditionRow = {
  key: string;
  name: string;
  version: string;
  released_on: string | null;
  checksum: string | null;
  published: boolean;
};

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(name + " is required before the English tafsir sync can reach production.");
  return value;
}

const supabaseUrl = assertCanonicalSupabaseProjectUrl(required("SUPABASE_URL"));
const serviceRoleKey = required("SUPABASE_SERVICE_ROLE_KEY");

async function supabase<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(supabaseUrl + path, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      apikey: serviceRoleKey,
      Authorization: "Bearer " + serviceRoleKey,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error("Supabase " + response.status + ": " + (await response.text()).slice(0, 400));
  }
  const raw = await response.text();
  return (raw.trim() ? JSON.parse(raw) : {}) as T;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The release the publisher currently offers, as its own resource page states it. */
async function fetchUpstreamRelease(): Promise<{ version: string; releasedOn: string | null }> {
  const page = await fetch(RESOURCE_PAGE, {
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (page.ok) {
    const html = await page.text();
    const release = /"release":\{"version":"([^"]+)","updatedOn":"([^"]+)"/.exec(html);
    if (release) {
      // The page states the date as "23 June 2025". Read it as that calendar date rather
      // than through Date.parse, which would shift it by a day wherever the runner's
      // timezone sits west of the publisher's.
      const stated = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(release[2].trim());
      const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
      let releasedOn: string | null = null;
      if (stated) {
        const month = months.indexOf(stated[2].toLowerCase());
        if (month >= 0) {
          releasedOn = `${stated[3]}-${String(month + 1).padStart(2, "0")}-${stated[1].padStart(2, "0")}`;
        }
      }
      if (!releasedOn) {
        const parsed = Date.parse(release[2]);
        releasedOn = Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : null;
      }
      return { version: release[1], releasedOn };
    }
  }

  const list = await fetch(API_BASE.replace("/tafsirs", "/resources/tafsirs"), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!list.ok) throw new Error("QUL resource list answered " + list.status);
  const body = (await list.json()) as { tafsirs?: { id: number; updated_at?: number }[] };
  const entry = body.tafsirs?.find((row) => row.id === RESOURCE_ID);
  if (!entry?.updated_at) throw new Error("QUL resource list has no English Al-Mukhtasar entry");
  return {
    version: String(entry.updated_at),
    releasedOn: new Date(entry.updated_at * 1000).toISOString().slice(0, 10),
  };
}

async function fetchPassages(counts: Map<number, number>): Promise<Passage[]> {
  const passages: Passage[] = [];
  for (let surah = 1; surah <= 114; surah += 1) {
    const ayahs = counts.get(surah);
    if (!ayahs) throw new Error("no ayah count for surah " + surah);
    const url = `${API_BASE}/${RESOURCE_ID}/by_range?from=${surah}:1&to=${surah}:${ayahs}&per_page=400`;
    let body: { tafsirs?: Passage[] } | null = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) {
        body = (await response.json()) as { tafsirs?: Passage[] };
        break;
      }
      if (response.status === 429 || response.status >= 500) {
        await sleep(1_500 * (attempt + 1));
        continue;
      }
      throw new Error(`English tafsir surah ${surah}: upstream answered ${response.status}`);
    }
    if (!body) throw new Error(`English tafsir surah ${surah}: upstream never answered`);
    for (const passage of body.tafsirs ?? []) {
      passages.push({ id: passage.id, verses: passage.verses, text: passage.text });
    }
    await sleep(120);
  }
  return passages;
}

function expand(passages: Passage[]): { surah_id: number; ayah_number: number; passage_id: number; verses: string[]; tafsir_en: string }[] {
  const rows = new Map<string, { surah_id: number; ayah_number: number; passage_id: number; verses: string[]; tafsir_en: string }>();
  for (const passage of passages) {
    for (const verse of passage.verses) {
      const [surah, ayah] = verse.split(":").map(Number);
      if (!surah || !ayah) throw new Error("unreadable verse key from upstream: " + verse);
      rows.set(verse, {
        surah_id: surah,
        ayah_number: ayah,
        passage_id: passage.id,
        verses: passage.verses,
        tafsir_en: passage.text,
      });
    }
  }
  return [...rows.values()].sort((a, b) => a.surah_id - b.surah_id || a.ayah_number - b.ayah_number);
}

function checksum(rows: { surah_id: number; ayah_number: number; passage_id: number; tafsir_en: string }[]): string {
  const hash = createHash("sha256");
  for (const row of rows) {
    hash.update(`${row.surah_id}:${row.ayah_number}\t${row.passage_id}\t${row.tafsir_en}\n`);
  }
  return hash.digest("hex");
}

async function main(): Promise<void> {
  const upstream = await fetchUpstreamRelease();
  const current = await supabase<EditionRow[]>(
    `/rest/v1/quran_tafsir_editions?key=eq.${EDITION_KEY}&select=key,name,version,released_on,checksum,published`,
  );
  const edition = current?.[0];

  console.log(
    `English Al-Mukhtasar: upstream version ${upstream.version}` +
      (upstream.releasedOn ? ` (${upstream.releasedOn})` : "") +
      `, stored ${edition?.version ?? "none"}`,
  );

  if (edition && edition.version === upstream.version && edition.checksum) {
    console.log("English Al-Mukhtasar: no new release; nothing to do.");
    return;
  }

  const surahs = await supabase<SurahRow[]>("/rest/v1/quran_surahs?select=id,ayahs_count&order=id.asc");
  const counts = new Map(surahs.map((surah) => [surah.id, surah.ayahs_count]));
  const passages = await fetchPassages(counts);
  const rows = expand(passages);

  if (rows.length !== EXPECTED_AYAHS) {
    throw new Error(`English Al-Mukhtasar covers ${rows.length} ayahs, expected ${EXPECTED_AYAHS}; refusing to store an incomplete edition.`);
  }
  const empty = rows.filter((row) => !row.tafsir_en.trim());
  if (empty.length > 0) {
    throw new Error(`English Al-Mukhtasar has ${empty.length} empty passages; refusing to store them.`);
  }

  const digest = checksum(rows);
  console.log(`English Al-Mukhtasar: ${passages.length} passages covering ${rows.length} ayahs, checksum ${digest}`);

  // PostgREST refuses an unfiltered DELETE, so the sweep names the whole key range.
  await supabase("/rest/v1/quran_tafsir_english_import?surah_id=gte.0", {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
  for (let index = 0; index < rows.length; index += CHUNK) {
    const chunk = rows.slice(index, index + CHUNK);
    await supabase("/rest/v1/quran_tafsir_english_import?on_conflict=surah_id,ayah_number", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(chunk),
    });
  }

  await supabase(`/rest/v1/quran_tafsir_editions?key=eq.${EDITION_KEY}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      name: EDITION_NAME,
      language: "en",
      version: upstream.version,
      released_on: upstream.releasedOn,
      source_name: SOURCE_NAME,
      source_url: SOURCE_URL,
      provenance_url: RESOURCE_PAGE,
      passages_count: passages.length,
      ayah_count: rows.length,
      checksum: digest,
      retrieved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  });

  const published = edition?.published ?? false;
  if (published) {
    const result = await supabase<number>("/rest/v1/rpc/publish_quran_tafsir_english", {
      method: "POST",
      body: JSON.stringify({ p_edition_key: EDITION_KEY }),
    });
    console.log(`English Al-Mukhtasar: published ${result} rows into quran_tafsir.`);
  } else {
    console.log("English Al-Mukhtasar: edition is not published; the refreshed copy is staged only.");
  }

  const stagedResponse = await fetch(
    supabaseUrl + "/rest/v1/quran_tafsir_english_import?select=surah_id&limit=1",
    {
      method: "HEAD",
      headers: {
        apikey: serviceRoleKey,
        Authorization: "Bearer " + serviceRoleKey,
        Prefer: "count=exact",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  const stagedCount = stagedResponse.headers.get("content-range")?.split("/")[1] ?? "unknown";
  console.log(`English Al-Mukhtasar: staged copy holds ${stagedCount} ayahs.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
