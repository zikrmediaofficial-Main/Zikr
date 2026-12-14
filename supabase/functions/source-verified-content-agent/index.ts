import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { authorizeSchedulerBearer } from "../_shared/scheduler-auth.ts";
import { createQuranFoundationClient } from "./quran-foundation.ts";
import { getSourceAgentRunStatus, getSourceParserSkipReason, parseSourceItems } from "./parse-items.ts";
import type { SourceItem } from "./parse-items.ts";
import {
  nextBookNumber,
  nextCollectionName,
  parseSunnahHadithsUrl,
  readBookNumbers,
  readCollectionNames,
  readNextPageNumber,
  sunnahHadithsUrl,
  type SunnahTarget,
} from "./sunnah-cursor.ts";
import {
  decideAutoPublish,
  parseTafsirKey,
  parseVerseKey,
  type AutoPublishCandidate,
} from "./auto-publish.ts";

const PROJECT_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

if (!PROJECT_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing Supabase Edge Function service credentials.");
}

const supabase = createClient(PROJECT_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Source = {
  id: string;
  name: string;
  base_url: string;
  fetch_url: string | null;
  api_key_secret_name: string | null;
  source_type: "quran" | "hadith" | "dua" | "tafsir" | "article";
  parser_key: string;
  pagination_page: number | null;
};

type ProcessResult = {
  fetched: number;
  queued: number;
  skipped: number;
  failed: number;
  reason?: string;
  nextPage?: number;
  nextFetchUrl?: string;
};

type QueueInsert = {
  external_id: string;
  content_type: "quran" | "tafsir";
  title: string;
  body: string;
  source_url: string;
  content_hash: string;
  metadata: Record<string, unknown>;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function isAuthorized(request: Request): Promise<boolean> {
  return authorizeSchedulerBearer(
    request.headers.get("authorization"),
    async () => {
      const { data, error } = await supabase.rpc("get_push_scheduler_secret");
      return error ? null : data;
    },
  );
}

let quranFoundationClient: ReturnType<typeof createQuranFoundationClient> | null = null;
let quranFoundationClientKey = "";

function getQuranFoundationClient() {
  const clientId = Deno.env.get("QF_CLIENT_ID") ?? "";
  const clientSecret = Deno.env.get("QF_CLIENT_SECRET") ?? "";
  if (!clientId || !clientSecret) return null;

  const environment = Deno.env.get("QF_ENV") ?? "prelive";
  const clientKey = `${environment}:${clientId}`;
  if (!quranFoundationClient || quranFoundationClientKey !== clientKey) {
    quranFoundationClient = createQuranFoundationClient({ clientId, clientSecret, environment });
    quranFoundationClientKey = clientKey;
  }
  return quranFoundationClient;
}

async function requestBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.clone().json().catch(() => null);
  return isRecord(body) ? body : {};
}

function extractArray(payload: unknown, key: string): Record<string, unknown>[] {
  if (!isRecord(payload) || !Array.isArray(payload[key])) {
    throw new Error(`Quran Foundation response is missing ${key}.`);
  }
  return payload[key].filter(isRecord);
}

function findMuyassarResource(resources: Record<string, unknown>[]): Record<string, unknown> | null {
  return resources.find(resource => {
    const name = typeof resource.name === "string" ? resource.name : "";
    const author = typeof resource.author_name === "string" ? resource.author_name : "";
    const slug = typeof resource.slug === "string" ? resource.slug : "";
    const combined = `${name} ${author} ${slug}`.toLowerCase();
    return /muyassar|moyassar|muyaser|الميسر/.test(combined);
  }) ?? null;
}

async function handleQuranFoundationPreflight(request: Request): Promise<Response | null> {
  const body = await requestBody(request);
  if (body.mode !== "qf_preflight" && body.mode !== "qf_production_preflight") return null;

  const environment = Deno.env.get("QF_ENV") ?? "prelive";
  const mode = body.mode;
  const expectedEnvironment = mode === "qf_preflight" ? "prelive" : "production";
  if (environment !== expectedEnvironment) {
    return json({ ok: false, error: "environment_mode_mismatch", expectedEnvironment }, 409);
  }

  const client = getQuranFoundationClient();
  if (!client) return json({ ok: false, error: "missing_quran_foundation_credentials" }, 503);

  try {
    const payload = await client.fetchChapters();
    const parsed = parseSourceItems(
      { parser_key: "quran_foundation_v4" },
      payload,
      new Date().toISOString(),
    );
    if (parsed.kind !== "items" || parsed.items.length === 0) {
      return json({ ok: false, error: "quran_foundation_parser_returned_no_chapters" }, 502);
    }
    return json({
      ok: true,
      environment: expectedEnvironment,
      chapterCount: parsed.items.length,
      sampleChapters: parsed.items.slice(0, 3).map(({ externalId, title }) => ({ externalId, title })),
      databaseWrites: 0,
    });
  } catch (error) {
    return json({
      ok: false,
      error: error instanceof Error ? error.message : "quran_foundation_preflight_failed",
      databaseWrites: 0,
    }, 502);
  }
}

async function handleQuranFoundationReadiness(request: Request): Promise<Response | null> {
  const body = await requestBody(request);
  if (body.mode !== "qf_content_preflight") return null;

  const environment = Deno.env.get("QF_ENV") ?? "prelive";
  if (environment !== "production") {
    return json({ ok: false, error: "environment_mode_mismatch", expectedEnvironment: "production" }, 409);
  }

  const client = getQuranFoundationClient();
  if (!client) return json({ ok: false, error: "missing_quran_foundation_credentials" }, 503);

  try {
    const [chaptersPayload, versesPayload, tafsirResourcesPayload] = await Promise.all([
      client.fetchChapters(),
      client.fetchVersesByChapter(1, 1, 50),
      client.fetchTafsirResources("ar"),
    ]);
    const chapters = extractArray(chaptersPayload, "chapters");
    const verses = extractArray(versesPayload, "verses");
    const tafsirResources = extractArray(tafsirResourcesPayload, "tafsirs");
    const alFatihah = chapters.find(chapter => Number(chapter.id) === 1);
    if (!alFatihah || verses.length !== 7) {
      return json({
        ok: false,
        error: "quran_verse_preflight_validation_failed",
        chapterFound: Boolean(alFatihah),
        verseCount: verses.length,
        databaseWrites: 0,
      }, 502);
    }

    const invalidVerse = verses.some(verse =>
      Number(verse.chapter_id) !== 1 ||
      !Number.isInteger(Number(verse.verse_number)) ||
      typeof verse.text_uthmani !== "string" ||
      verse.text_uthmani.trim().length === 0
    );
    if (invalidVerse) {
      return json({ ok: false, error: "quran_verse_payload_validation_failed", databaseWrites: 0 }, 502);
    }

    const muyassar = findMuyassarResource(tafsirResources);
    let tafsirSample: Record<string, unknown> = { matched: false };
    if (muyassar && typeof muyassar.id === "number") {
      const tafsirPayload = await client.fetchTafsirsByChapter(muyassar.id, 1, 1, 50);
      const tafsirRows = extractArray(tafsirPayload, "tafsirs");
      const firstTafsir = tafsirRows.find(row =>
        Number(row.chapter_id) === 1 &&
        Number.isInteger(Number(row.verse_number)) &&
        typeof row.text === "string" &&
        row.text.trim().length > 0
      );
      tafsirSample = {
        matched: true,
        resourceId: muyassar.id,
        resourceName: typeof muyassar.name === "string" ? muyassar.name : null,
        authorName: typeof muyassar.author_name === "string" ? muyassar.author_name : null,
        rowCount: tafsirRows.length,
        sampleVerseKey: firstTafsir?.verse_key ?? null,
        sampleTextAvailable: Boolean(firstTafsir),
      };
      if (!firstTafsir) {
        return json({ ok: false, error: "muyassar_tafsir_payload_validation_failed", tafsirSample, databaseWrites: 0 }, 502);
      }
    }

    return json({
      ok: true,
      environment,
      chapterCount: chapters.length,
      verseCount: verses.length,
      verseSample: verses.slice(0, 2).map(verse => ({
        verseKey: verse.verse_key ?? null,
        verseNumber: verse.verse_number ?? null,
        hasUthmaniText: typeof verse.text_uthmani === "string" && verse.text_uthmani.length > 0,
      })),
      arabicTafsirResourceCount: tafsirResources.length,
      muyassarResource: muyassar ? {
        id: muyassar.id ?? null,
        name: muyassar.name ?? null,
        authorName: muyassar.author_name ?? null,
        slug: muyassar.slug ?? null,
      } : null,
      tafsirSample,
      databaseWrites: 0,
    });
  } catch (error) {
    return json({
      ok: false,
      error: error instanceof Error ? error.message : "quran_foundation_content_preflight_failed",
      databaseWrites: 0,
    }, 502);
  }
}

async function insertPendingQueueRows(sourceId: string, rows: QueueInsert[], retrievedAt: string) {
  const payload = rows.map(row => ({
    source_id: sourceId,
    external_id: row.external_id,
    content_type: row.content_type,
    title: row.title,
    body: row.body,
    source_url: row.source_url,
    source_retrieved_at: retrievedAt,
    content_hash: row.content_hash,
    status: "pending",
    is_machine_generated: false,
    metadata: row.metadata,
    updated_at: retrievedAt,
  }));
  const { data, error } = await supabase
    .from("content_agent_queue")
    .upsert(payload, { onConflict: "source_id,external_id", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

async function handleQuranFoundationPilotIngest(request: Request): Promise<Response | null> {
  const body = await requestBody(request);
  if (body.mode !== "qf_ingest_fatiha_pilot") return null;

  const environment = Deno.env.get("QF_ENV") ?? "prelive";
  if (environment !== "production") {
    return json({ ok: false, error: "environment_mode_mismatch", expectedEnvironment: "production" }, 409);
  }
  const client = getQuranFoundationClient();
  if (!client) return json({ ok: false, error: "missing_quran_foundation_credentials" }, 503);

  const { data: source, error: sourceError } = await supabase
    .from("content_agent_sources")
    .select("id,enabled")
    .eq("parser_key", "quran_foundation_v4")
    .single();
  if (sourceError || !source || source.enabled !== false) {
    return json({ ok: false, error: "quran_source_missing_or_not_disabled" }, 409);
  }

  let verses: Record<string, unknown>[];
  let tafsirRows: Record<string, unknown>[];
  let tafsirResource: Record<string, unknown>;
  try {
    const [versesPayload, resourcesPayload] = await Promise.all([
      client.fetchVersesByChapter(1, 1, 50),
      client.fetchTafsirResources("ar"),
    ]);
    verses = extractArray(versesPayload, "verses");
    const resources = extractArray(resourcesPayload, "tafsirs");
    const matched = findMuyassarResource(resources);
    if (!matched || typeof matched.id !== "number") {
      return json({ ok: false, error: "verified_muyassar_resource_not_found", databaseWrites: 0 }, 409);
    }
    tafsirResource = matched;
    const tafsirPayload = await client.fetchTafsirsByChapter(matched.id, 1, 1, 50);
    tafsirRows = extractArray(tafsirPayload, "tafsirs");
  } catch (error) {
    return json({
      ok: false,
      error: error instanceof Error ? error.message : "quran_foundation_pilot_fetch_failed",
      databaseWrites: 0,
    }, 502);
  }

  // The verses endpoint does not always return chapter_id, so the chapter is
  // read from the verse key when it is absent. Both are checked against 1.
  if (verses.length !== 7 ||
      verses.some(verse => {
        const verseKey = typeof verse.verse_key === "string" ? verse.verse_key : "";
        const inChapterOne = Number(verse.chapter_id) === 1 || verseKey.startsWith("1:");
        return !inChapterOne ||
          !Number.isInteger(Number(verse.verse_number)) ||
          !verseKey ||
          typeof verse.text_uthmani !== "string" || !verse.text_uthmani.trim();
      })) {
    return json({ ok: false, error: "fatiha_verse_batch_validation_failed", databaseWrites: 0 }, 502);
  }

  const tafsirByKey = new Map<string, Record<string, unknown>>();
  for (const row of tafsirRows) {
    const key = typeof row.verse_key === "string"
      ? row.verse_key
      : Number(row.chapter_id) === 1 && Number.isInteger(Number(row.verse_number))
        ? `1:${Number(row.verse_number)}`
        : "";
    if (key && typeof row.text === "string" && row.text.trim()) tafsirByKey.set(key, row);
  }
  const expectedKeys = verses.map(verse => String(verse.verse_key));
  const missingTafsir = expectedKeys.filter(key => !tafsirByKey.has(key));
  if (missingTafsir.length > 0) {
    return json({
      ok: false,
      error: "fatiha_tafsir_incomplete",
      missingTafsirCount: missingTafsir.length,
      databaseWrites: 0,
    }, 409);
  }

  const retrievedAt = new Date().toISOString();
  const tafsirName = typeof tafsirResource.name === "string" ? tafsirResource.name : "Tafsir Muyassar";
  const rows: QueueInsert[] = [];
  for (const verse of verses) {
    const verseKey = String(verse.verse_key);
    const verseNumber = Number(verse.verse_number);
    const verseUrl = `https://quran.com/1/${verseNumber}`;
    rows.push({
      external_id: `qf:verse:${verseKey}`,
      content_type: "quran",
      title: `الفاتحة — الآية ${verseNumber}`,
      body: String(verse.text_uthmani),
      source_url: verseUrl,
      content_hash: await sha256(`qf:verse:${verseKey}:${verseUrl}`),
      metadata: {
        provider: "quran_foundation",
        kind: "verse",
        chapterId: 1,
        verseNumber,
        verseKey,
        retrievedAt,
        originalMetadata: {
          verseId: verse.id ?? null,
          juzNumber: verse.juz_number ?? null,
          pageNumber: verse.page_number ?? null,
        },
      },
    });
    const tafsir = tafsirByKey.get(verseKey)!;
    rows.push({
      external_id: `qf:tafsir:${String(tafsirResource.id)}:${verseKey}`,
      content_type: "tafsir",
      title: `التفسير — الفاتحة، الآية ${verseNumber} — ${tafsirName}`,
      body: String(tafsir.text),
      source_url: verseUrl,
      content_hash: await sha256(`qf:tafsir:${String(tafsirResource.id)}:${verseKey}:${verseUrl}`),
      metadata: {
        provider: "quran_foundation",
        kind: "tafsir",
        resourceId: tafsirResource.id,
        resourceName: tafsirName,
        authorName: tafsirResource.author_name ?? null,
        languageName: tafsir.language_name ?? tafsirResource.language_name ?? "arabic",
        chapterId: 1,
        verseNumber,
        verseKey,
        retrievedAt,
        providerTafsirId: tafsir.id ?? null,
      },
    });
  }

  const { data: run, error: runError } = await supabase
    .from("content_agent_runs")
    .insert({ started_at: retrievedAt, status: "running" })
    .select("id")
    .single();
  if (runError || !run) return json({ ok: false, error: "unable_to_create_ingestion_run" }, 500);

  try {
    const queued = await insertPendingQueueRows(source.id, rows, retrievedAt);
    const finishedAt = new Date().toISOString();
    await supabase.from("content_agent_runs").update({
      finished_at: finishedAt,
      status: "succeeded",
      fetched_count: rows.length,
      queued_count: queued,
      details: {
        mode: "qf_ingest_fatiha_pilot",
        chapterNumber: 1,
        versesFetched: verses.length,
        tafsirRowsFetched: tafsirRows.length,
        queuedRows: queued,
        pendingOnly: true,
        publishingPerformed: false,
        sourceEnabled: false,
      },
    }).eq("id", run.id);

    return json({
      ok: true,
      environment,
      chapterNumber: 1,
      versesFetched: verses.length,
      tafsirRowsFetched: tafsirRows.length,
      queuedRows: queued,
      pendingOnly: true,
      publishingPerformed: false,
      sourceEnabled: false,
      runId: run.id,
    });
  } catch (error) {
    await supabase.from("content_agent_runs").update({
      finished_at: new Date().toISOString(),
      status: "failed",
      failed_count: 1,
      details: { mode: "qf_ingest_fatiha_pilot", error: "queue_insert_failed" },
    }).eq("id", run.id);
    return json({ ok: false, error: error instanceof Error ? error.message : "queue_insert_failed" }, 500);
  }
}

const SUNNAH_MAX_PAGES_PER_RUN = 5;

function resolveFetchUrl(source: Source): string {
  if (!source.fetch_url) throw new Error("missing_fetch_url");
  if (source.parser_key === "sunnah_api") {
    const target = parseSunnahHadithsUrl(source.fetch_url);
    if (!target) throw new Error("invalid_sunnah_api_endpoint");
    return sunnahHadithsUrl({
      ...target,
      page: Math.max(1, source.pagination_page ?? target.page),
    });
  }
  return new URL(source.fetch_url).toString();
}

async function fetchProviderJson(url: string, headers: Headers, provider: string): Promise<unknown> {
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${provider} returned HTTP ${response.status}`);
  return await response.json();
}

async function queueParsedItems(source: Source, items: SourceItem[], now: string): Promise<number> {
  let queued = 0;
  for (const item of items) {
    const contentHash = await sha256(`${source.id}:${item.externalId}:${item.sourceUrl}`);
    const { data: insertedRows, error } = await supabase
      .from("content_agent_queue")
      .upsert({
        source_id: source.id,
        external_id: item.externalId,
        content_type: source.source_type,
        title: item.title,
        body: item.body,
        source_url: item.sourceUrl,
        source_retrieved_at: now,
        content_hash: contentHash,
        status: "pending",
        is_machine_generated: false,
        metadata: item.metadata,
        updated_at: now,
      }, { onConflict: "source_id,external_id", ignoreDuplicates: true })
      .select("id");
    if (error) throw error;
    queued += insertedRows?.length ?? 0;
  }
  return queued;
}

/**
 * Sunnah.com serves hadiths one book page at a time. A run walks a bounded
 * number of pages, stepping to the next book when a book ends and to the next
 * collection when a collection ends, then stores the cursor on the source row.
 */
async function advanceSunnahTarget(target: SunnahTarget, headers: Headers): Promise<SunnahTarget> {
  const books = readBookNumbers(
    await fetchProviderJson(
      `https://api.sunnah.com/v1/collections/${target.collection}/books`,
      headers,
      "Sunnah.com API",
    ),
  );
  const nextBook = nextBookNumber(books, target.book);
  if (nextBook) return { collection: target.collection, book: nextBook, page: 1 };

  const collections = readCollectionNames(
    await fetchProviderJson("https://api.sunnah.com/v1/collections", headers, "Sunnah.com API"),
  );
  const nextCollection = nextCollectionName(collections, target.collection);
  if (!nextCollection) return { collection: target.collection, book: target.book, page: 1 };
  const nextBooks = readBookNumbers(
    await fetchProviderJson(
      `https://api.sunnah.com/v1/collections/${nextCollection}/books`,
      headers,
      "Sunnah.com API",
    ),
  );
  return { collection: nextCollection, book: nextBookNumber(nextBooks, "") ?? "1", page: 1 };
}

async function ingestSunnahPages(source: Source, apiKey: string, now: string): Promise<ProcessResult> {
  const headers = new Headers({ Accept: "application/json", "X-API-Key": apiKey });
  const start = parseSunnahHadithsUrl(source.fetch_url);
  if (!start) throw new Error("invalid_sunnah_api_endpoint");
  let target: SunnahTarget = { ...start, page: Math.max(1, source.pagination_page ?? start.page) };
  let fetched = 0;
  let queued = 0;

  for (let index = 0; index < SUNNAH_MAX_PAGES_PER_RUN; index += 1) {
    const payload = await fetchProviderJson(sunnahHadithsUrl(target), headers, "Sunnah.com API");
    const parseResult = parseSourceItems(source, payload, now);
    if (parseResult.kind === "skipped") {
      return {
        fetched,
        queued,
        skipped: 1,
        failed: 0,
        reason: parseResult.reason,
        nextPage: target.page,
        nextFetchUrl: sunnahHadithsUrl(target),
      };
    }
    fetched += parseResult.items.length;
    queued += await queueParsedItems(source, parseResult.items, now);
    const nextPage = readNextPageNumber(payload);
    if (nextPage !== null) {
      target = { ...target, page: nextPage };
      continue;
    }
    target = await advanceSunnahTarget(target, headers);
  }

  return {
    fetched,
    queued,
    skipped: 0,
    failed: 0,
    nextPage: target.page,
    nextFetchUrl: sunnahHadithsUrl(target),
  };
}

async function processSource(source: Source, now: string): Promise<ProcessResult> {
  const parserSkipReason = getSourceParserSkipReason(source);
  if (parserSkipReason) {
    return { fetched: 0, queued: 0, skipped: 1, failed: 0, reason: parserSkipReason };
  }
  if (!source.fetch_url) {
    return { fetched: 0, queued: 0, skipped: 1, failed: 0, reason: "missing_fetch_url" };
  }
  if (source.parser_key === "sunnah_api") {
    const apiKey = source.api_key_secret_name ? Deno.env.get(source.api_key_secret_name) : undefined;
    if (!apiKey) {
      return { fetched: 0, queued: 0, skipped: 1, failed: 0, reason: "missing_source_secret" };
    }
    return await ingestSunnahPages(source, apiKey, now);
  }

  let payload: unknown;
  if (source.parser_key === "quran_foundation_v4") {
    const client = getQuranFoundationClient();
    if (!client) {
      return { fetched: 0, queued: 0, skipped: 1, failed: 0, reason: "missing_quran_foundation_credentials" };
    }
    payload = await client.fetchChapters();
  } else {
    const headers = new Headers({ Accept: "application/json" });
    if (source.api_key_secret_name) {
      const key = Deno.env.get(source.api_key_secret_name);
      if (!key) return { fetched: 0, queued: 0, skipped: 1, failed: 0, reason: "missing_source_secret" };
      headers.set("Authorization", `Bearer ${key}`);
    }
    payload = await fetchProviderJson(resolveFetchUrl(source), headers, source.name);
  }

  const parseResult = parseSourceItems(source, payload, now);
  if (parseResult.kind === "skipped") {
    return {
      fetched: 0,
      queued: 0,
      skipped: 1,
      failed: 0,
      reason: parseResult.reason,
    };
  }
  const queued = await queueParsedItems(source, parseResult.items, now);
  return {
    fetched: parseResult.items.length,
    queued,
    skipped: 0,
    failed: 0,
  };
}

function nextDailyRunAt(startedAt: string): string {
  const next = new Date(startedAt);
  next.setUTCHours(3, 0, 0, 0);
  if (next.getTime() <= Date.parse(startedAt)) next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

type AutoPublishRow = AutoPublishCandidate & { id: string; source_id: string };

async function autoPublishEnabled(): Promise<boolean> {
  const { data, error } = await supabase
    .from("admin_settings")
    .select("value")
    .eq("key", "content_auto_publish_enabled")
    .maybeSingle();
  if (error) return false;
  return data?.value === true || data?.value === "true";
}

async function recordAutoPublish(
  row: AutoPublishRow,
  action: "inserted" | "updated" | "attested",
  targetTable: string,
  targetId: string | null,
  checks: unknown,
  now: string,
): Promise<void> {
  const { error: auditError } = await supabase.from("content_auto_publish_audit").insert({
    queue_id: row.id,
    source_id: row.source_id,
    content_type: row.content_type,
    external_id: row.external_id,
    action,
    target_table: targetTable,
    target_id: targetId,
    checks,
  });
  if (auditError) throw auditError;
  const { error: queueError } = await supabase
    .from("content_agent_queue")
    .update({ status: "published", updated_at: now, error_message: null })
    .eq("id", row.id);
  if (queueError) throw queueError;
}

async function failAutoPublish(row: AutoPublishRow, reason: string, checks: unknown, now: string): Promise<void> {
  await supabase.from("content_agent_queue").update({
    status: "failed",
    error_message: reason.slice(0, 300),
    updated_at: now,
  }).eq("id", row.id);
  await supabase.from("content_auto_publish_audit").insert({
    queue_id: row.id,
    source_id: row.source_id,
    content_type: row.content_type,
    external_id: row.external_id,
    action: "attested",
    target_table: "none",
    target_id: null,
    checks: { reason, checks },
  }).then(() => undefined, () => undefined);
}

/**
 * Publishes vetted-source content without a human step. Every row is validated
 * per type first; a failed check leaves the row unpublished with its reason.
 */
async function runAutoPublishPass(now: string) {
  const summary = {
    enabled: false,
    considered: 0,
    published: 0,
    failed: 0,
    results: [] as Array<Record<string, unknown>>,
  };
  if (!(await autoPublishEnabled())) return summary;
  summary.enabled = true;
  const { data: rows, error } = await supabase
    .from("content_agent_queue")
    .select("id,source_id,content_type,external_id,body,source_url,metadata")
    .eq("status", "pending")
    .in("content_type", ["quran", "tafsir", "hadith"])
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) throw error;

  for (const raw of (rows ?? []) as AutoPublishRow[]) {
    summary.considered += 1;
    try {
      if (raw.content_type === "quran") {
        const key = parseVerseKey(raw.external_id);
        let canonical: { textUthmani: string | null; textAr: string | null } | null = null;
        if (key) {
          const { data: ayah } = await supabase
            .from("quran_ayahs")
            .select("text_uthmani,text_ar")
            .eq("surah_id", key.surah)
            .eq("ayah_number", key.ayah)
            .maybeSingle();
          canonical = ayah ? { textUthmani: ayah.text_uthmani, textAr: ayah.text_ar } : null;
        }
        const decision = decideAutoPublish(raw, canonical);
        if (!decision.publish || !key) {
          await failAutoPublish(raw, decision.reason ?? "validation_failed", decision.checks, now);
          summary.failed += 1;
          summary.results.push({ external_id: raw.external_id, published: false, reason: decision.reason });
          continue;
        }
        // The canonical text is never rewritten by an agent: the queue row attests it.
        await recordAutoPublish(raw, "attested", "quran_ayahs", null, decision.checks, now);
        summary.published += 1;
        summary.results.push({ external_id: raw.external_id, published: true, action: "attested" });
        continue;
      }

      if (raw.content_type === "tafsir") {
        const decision = decideAutoPublish(raw);
        const key = parseTafsirKey(raw.external_id);
        if (!decision.publish || !key) {
          await failAutoPublish(raw, decision.reason ?? "validation_failed", decision.checks, now);
          summary.failed += 1;
          summary.results.push({ external_id: raw.external_id, published: false, reason: decision.reason });
          continue;
        }
        // One tafsir row per ayah: the corpus is asserted at exactly one row per
        // (surah, ayah) by the release gate. Matching on source_url let a second
        // edition of the same ayah (quran.com vs alquran.cloud) insert a duplicate
        // row, so the lookup is keyed on the ayah alone and an existing row is
        // updated in place instead of duplicated.
        const { data: existing } = await supabase
          .from("quran_tafsir")
          .select("id")
          .eq("surah_id", key.surah)
          .eq("ayah_number", key.ayah)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        const targetId = existing?.id ?? null;
        if (!targetId) {
          const { data: inserted, error: insertError } = await supabase
            .from("quran_tafsir")
            .insert({
              surah_id: key.surah,
              ayah_number: key.ayah,
              tafsir_ar: raw.body,
              author: decision.author,
              source_url: raw.source_url,
              retrieved_at: now,
            })
            .select("id")
            .single();
          if (insertError) throw insertError;
          await recordAutoPublish(raw, "inserted", "quran_tafsir", inserted?.id ?? null, decision.checks, now);
          summary.published += 1;
          summary.results.push({ external_id: raw.external_id, published: true, action: "inserted" });
          continue;
        }
        const { error: updateError } = await supabase
          .from("quran_tafsir")
          .update({
            tafsir_ar: raw.body,
            author: decision.author,
            source_url: raw.source_url,
            retrieved_at: now,
          })
          .eq("id", targetId);
        if (updateError) throw updateError;
        await recordAutoPublish(raw, "updated", "quran_tafsir", targetId, decision.checks, now);
        summary.published += 1;
        summary.results.push({ external_id: raw.external_id, published: true, action: "updated" });
        continue;
      }

      const decision = decideAutoPublish(raw);
      if (!decision.publish || !decision.bookSlug || !decision.hadithNumber) {
        await failAutoPublish(raw, decision.reason ?? "validation_failed", decision.checks, now);
        summary.failed += 1;
        summary.results.push({ external_id: raw.external_id, published: false, reason: decision.reason });
        continue;
      }
      const { data: book } = await supabase
        .from("hadith_books")
        .select("id")
        .eq("slug", decision.bookSlug)
        .maybeSingle();
      if (!book?.id) {
        await failAutoPublish(raw, "unknown_hadith_book", decision.checks, now);
        summary.failed += 1;
        summary.results.push({ external_id: raw.external_id, published: false, reason: "unknown_hadith_book" });
        continue;
      }
      const { data: existingHadith } = await supabase
        .from("hadiths")
        .select("id")
        .eq("book_id", book.id)
        .eq("hadith_number", decision.hadithNumber)
        .maybeSingle();
      if (existingHadith?.id) {
        await recordAutoPublish(raw, "attested", "hadiths", existingHadith.id, decision.checks, now);
        summary.published += 1;
        summary.results.push({ external_id: raw.external_id, published: true, action: "attested" });
        continue;
      }
      const grades = Array.isArray(raw.metadata?.grades) ? raw.metadata?.grades as Array<Record<string, unknown>> : [];
      const grade = grades.map(entry => (typeof entry.grade === "string" ? entry.grade.trim() : "")).find(value => value.length > 0) ?? null;
      const { data: insertedHadith, error: hadithError } = await supabase
        .from("hadiths")
        .insert({
          book_id: book.id,
          hadith_number: decision.hadithNumber,
          text_ar: raw.body,
          grade_ar: grade,
          ref: raw.source_url,
          published: true,
        })
        .select("id")
        .single();
      if (hadithError) throw hadithError;
      await recordAutoPublish(raw, "inserted", "hadiths", insertedHadith?.id ?? null, decision.checks, now);
      summary.published += 1;
      summary.results.push({ external_id: raw.external_id, published: true, action: "inserted" });
    } catch (error) {
      summary.failed += 1;
      summary.results.push({
        external_id: raw.external_id,
        published: false,
        reason: error instanceof Error ? error.message : "auto_publish_error",
      });
      await supabase.from("content_agent_queue").update({
        status: "failed",
        error_message: (error instanceof Error ? error.message : "auto_publish_error").slice(0, 300),
        updated_at: now,
      }).eq("id", raw.id);
    }
  }
  return summary;
}

Deno.serve(async request => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!(await isAuthorized(request))) return json({ error: "Unauthorized" }, 401);

  const legacyPreflight = await handleQuranFoundationPreflight(request);
  if (legacyPreflight) return legacyPreflight;

  const body = await requestBody(request);
  if (body.mode === "qf_content_preflight") {
    const response = await handleQuranFoundationReadiness(request);
    if (response) return response;
  }
  if (body.mode === "auto_publish_pass") {
    const startedAt = new Date().toISOString();
    const result = await runAutoPublishPass(startedAt);
    return json({ ok: result.failed === 0, mode: "auto_publish_pass", ...result });
  }
  if (body.mode === "qf_ingest_fatiha_pilot") {
    const response = await handleQuranFoundationPilotIngest(request);
    if (response) return response;
  }

  const startedAt = new Date().toISOString();
  const { data: run, error: runError } = await supabase
    .from("content_agent_runs")
    .insert({ started_at: startedAt, status: "running" })
    .select("id")
    .single();
  if (runError) return json({ error: "Unable to create run record" }, 500);

  const summary = {
    fetched: 0,
    queued: 0,
    skipped: 0,
    failed: 0,
    sources: [] as Array<Record<string, unknown>>,
  };
  const { data: sources, error: sourceError } = await supabase
    .from("content_agent_sources")
    .select(
      "id,name,base_url,fetch_url,api_key_secret_name,source_type,parser_key,pagination_page"
    )
    .eq("enabled", true)
    .lte("next_run_at", startedAt)
    .limit(10);

  if (sourceError) {
    await supabase.from("content_agent_runs").update({
      finished_at: new Date().toISOString(),
      status: "failed",
      failed_count: 1,
      details: { error: sourceError.message },
    }).eq("id", run.id);
    return json({ error: "Unable to load sources" }, 500);
  }

  for (const source of (sources ?? []) as Source[]) {
    try {
      const result = await processSource(source, startedAt);
      summary.fetched += result.fetched;
      summary.queued += result.queued;
      summary.skipped += result.skipped;
      summary.sources.push({ name: source.name, ...result });
      await supabase.from("content_agent_sources").update({
        last_checked_at: startedAt,
        next_run_at: nextDailyRunAt(startedAt),
        ...(result.nextPage !== undefined ? { pagination_page: result.nextPage } : {}),
        ...(result.nextFetchUrl !== undefined ? { fetch_url: result.nextFetchUrl } : {}),
      }).eq("id", source.id);
    } catch (error) {
      summary.failed += 1;
      summary.sources.push({
        name: source.name,
        failed: 1,
        error: error instanceof Error ? error.message : "unknown error",
      });
      await supabase.from("content_agent_sources")
        .update({ last_checked_at: startedAt }).eq("id", source.id);
    }
  }

  let autoPublish: Awaited<ReturnType<typeof runAutoPublishPass>> | null = null;
  try {
    autoPublish = await runAutoPublishPass(startedAt);
  } catch (error) {
    autoPublish = {
      enabled: true,
      considered: 0,
      published: 0,
      failed: 1,
      results: [{ reason: error instanceof Error ? error.message : "auto_publish_error" }],
    };
  }

  const finalStatus = getSourceAgentRunStatus(summary);
  await supabase.from("content_agent_runs").update({
    finished_at: new Date().toISOString(),
    status: finalStatus,
    fetched_count: summary.fetched,
    queued_count: summary.queued,
    skipped_count: summary.skipped,
    failed_count: summary.failed,
    details: summary,
  }).eq("id", run.id);

  return json({ ok: summary.failed === 0 && summary.skipped === 0, runId: run.id, ...summary, autoPublish });
});
