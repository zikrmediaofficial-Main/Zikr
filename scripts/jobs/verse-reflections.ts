/**
 * Writes the per-verse reflection and the verse caption onto queued quran
 * videos, before they publish.
 *
 * The owner's report (Telegram 88081601) was that every caption was the same
 * generic template. A reflection has to be about the verse it sits under, so it
 * comes from the editorial planner against that verse's own source text, and
 * the caption is rebuilt from the result. Nothing here renders or publishes; it
 * only prepares the row, and the run prints every verse with its reflection so
 * a person can read them before they go out.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { canonicalPublicOrigin } from "../../src/lib/site";
import { buildVerseCaption, parseVerseTitle } from "../../src/features/social/services/verse-caption";
import { quranReciterArabicNameForCode } from "../../src/features/videos/services/quran-reciter";
import { generateAiVideoPlan } from "./template-video-automation";
import { isVideoAiPlanningEnabled } from "../../src/features/videos/providers/types";

type QueueRow = {
  id: string;
  title: string;
  body: string | null;
  content_type: string;
  metadata: Record<string, unknown> | null;
};

type Prepared = {
  id: string;
  title: string;
  verseText: string;
  reflection: string;
  body: string;
};

// An unset variable has to fall back. `Number("")` is 0, which is finite, so an unset value used
// to slip past this guard and the clamp turned it into the minimum instead of the default.
function boundedNumber(name: string, fallback: number, min: number, max: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function reflectionOf(row: QueueRow): string {
  const ai = row.metadata?.ai;
  if (!ai || typeof ai !== "object") return "";
  const reflection = (ai as Record<string, unknown>).reflection;
  return typeof reflection === "string" ? reflection.trim() : "";
}

function publicPathOf(row: QueueRow): string {
  const path = row.metadata?.publicPath;
  return typeof path === "string" && path.startsWith("/") ? path : "";
}

function sourceUrlOf(row: QueueRow, publicPath: string): string {
  const url = row.metadata?.sourceUrl;
  if (typeof url === "string" && /^https?:\/\//iu.test(url)) return url;
  return "https://quran.com" + publicPath.replace("/quran", "");
}

/** التفسير الميسر لهذه الآية من quran.com، وهو المصدر الذي يُبنى عليه التأمل. */
async function tafsirMuyassar(surah: string, ayah: string): Promise<string> {
  const url = "https://api.quran.com/api/v4/tafsirs/16/by_ayah/" + encodeURIComponent(surah + ":" + ayah);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error("tafsir lookup failed with HTTP " + response.status);
  const payload = await response.json() as { tafsir?: { text?: string } };
  const text = (payload.tafsir?.text ?? "").replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
  if (!text) throw new Error("tafsir lookup returned no text");
  return text;
}

async function main() {
  const dryRun = (process.env.REFLECTION_DRY_RUN ?? "").trim().toLowerCase() === "true";
  const limit = boundedNumber("REFLECTION_LIMIT", 5, 1, 40);
  const origin = canonicalPublicOrigin();

  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error("GEMINI_API_KEY is not set, so no reflection can be written.");
  }
  if (!isVideoAiPlanningEnabled()) {
    throw new Error("AI editorial planning is disabled for this run; set VIDEO_AI_ENABLED=true and VIDEO_FREE_ONLY=false, with GEMINI_API_KEY present.");
  }

  // An approved reflection is written verbatim, never re-drafted: the owner reads
  // every one and approves that exact text, so this path skips the model entirely
  // and only rebuilds the caption around the approved words.
  const approvedRow = (process.env.REFLECTION_APPROVED_ROW ?? "").trim();
  const approvedText = (process.env.REFLECTION_APPROVED_TEXT ?? "").trim();
  if (approvedRow && approvedText) {
    type ApprovedRow = { id: string; title: string; body: string | null; metadata: Record<string, unknown> | null; status: string; scheduled_at: string };
    const select = "select=id,title,body,metadata,status,scheduled_at&limit=1";
    const [row] = await supabaseServerAdminRequest<ApprovedRow[]>(
      "/rest/v1/social_publish_queue?status=eq.queued&content_type=eq.quran_video&id=eq." + encodeURIComponent(approvedRow) + "&" + select,
    );
    if (!row) throw new Error("approved row " + approvedRow + " is not a queued quran_video row");
    const verse = parseVerseTitle(row.title);
    const publicPath = publicPathOf(row as never);
    if (!verse || !publicPath) throw new Error("approved row " + approvedRow + " does not carry a verse and a public path");
    const body = buildVerseCaption({
      verseText: verse.verseText,
      reflection: approvedText,
      surahName: verse.surahName,
      ayahNumber: verse.ayahNumber,
      publicPath,
      canonicalOrigin: origin,
      // The case-insensitive lookup, and its null is kept: a row with no recorded reciter gets a
      // line that names no one, never the resolver's default. resolveQuranVideoReciter falls back
      // to Alafasy when the code is missing, which is right for choosing audio and wrong for
      // naming a man.
      reciterNameAr: quranReciterArabicNameForCode(row.metadata?.reciter),
    });
    const metadata = { ...(row.metadata ?? {}) } as Record<string, unknown>;
    metadata.ai = { ...((metadata.ai as Record<string, unknown>) ?? {}), reflection: approvedText };
    await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
      method: "PATCH",
      body: JSON.stringify({ body, metadata }),
    });
    const [after] = await supabaseServerAdminRequest<ApprovedRow[]>(
      "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id) + "&" + select,
    );
    console.log("[verse-reflections] approved reflection written " + JSON.stringify({
      id: after?.id,
      title: after?.title,
      status: after?.status,
      scheduledAt: after?.scheduled_at,
      reflection: (((after?.metadata ?? {}) as { ai?: { reflection?: string } }).ai?.reflection ?? ""),
      bodyLength: (after?.body ?? "").length,
    }));
    return;
  }

  const forceDraft = (process.env.REFLECTION_FORCE ?? "").trim().toLowerCase() === "true";
  const rows = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.queued&content_type=eq.quran_video"
    + (forceDraft ? "" : "&metadata->ai->>reflection=is.null")
    + "&select=id,title,body,content_type,metadata&order=scheduled_at.asc&limit=" + limit,
  );
  const prepared: Prepared[] = [];
  const failures: Array<{ id: string; reason: string }> = [];

  for (const row of rows) {
    const verse = parseVerseTitle(row.title);
    const publicPath = publicPathOf(row);
    if (!verse || !publicPath) {
      failures.push({ id: row.id, reason: "title or public path does not carry the verse" });
      continue;
    }
    const force = forceDraft;
    let reflection = force ? "" : reflectionOf(row);
    if (!reflection) {
      const surah = publicPath.split("/")[2] ?? "";
      let grounding = "";
      try {
        grounding = await tafsirMuyassar(surah, verse.ayahNumber);
      } catch (error) {
        failures.push({ id: row.id, reason: "tafsir unavailable: " + (error instanceof Error ? error.message : String(error)) });
        continue;
      }
      const plan = await generateAiVideoPlan(
        {
          id: row.id,
          title: row.title,
          category: "quran",
          description: verse.verseText,
          content: {
            textAr: verse.verseText,
            sourceUrl: sourceUrlOf(row, publicPath),
            publicPath,
            audience: "general",
          },
        } as never,
        undefined,
        // The plan model is slow under load: two 90s attempts timed out back to back on
        // 2026-12-10 while the same request had answered in under a minute earlier.
        { timeoutMs: 150_000, attempts: 2, groundingText: grounding },
      );
      reflection = (plan.reflection ?? "").trim();
    }
    if (!reflection) {
      failures.push({ id: row.id, reason: "the planner returned no reflection" });
      continue;
    }
    const body = buildVerseCaption({
      verseText: verse.verseText,
      reflection,
      surahName: verse.surahName,
      ayahNumber: verse.ayahNumber,
      publicPath,
      canonicalOrigin: origin,
      // The case-insensitive lookup, and its null is kept: a row with no recorded reciter gets a
      // line that names no one, never the resolver's default. resolveQuranVideoReciter falls back
      // to Alafasy when the code is missing, which is right for choosing audio and wrong for
      // naming a man.
      reciterNameAr: quranReciterArabicNameForCode(row.metadata?.reciter),
    });
    prepared.push({ id: row.id, title: row.title, verseText: verse.verseText, reflection, body });
    if (dryRun || force) continue;
    const metadata = { ...(row.metadata ?? {}) } as Record<string, unknown>;
    const ai = { ...((metadata.ai as Record<string, unknown>) ?? {}), reflection };
    metadata.ai = ai;
    await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
      method: "PATCH",
      body: JSON.stringify({ body, metadata }),
    });
  }

  console.log("[verse-reflections]", JSON.stringify({
    dryRun,
    canonicalOrigin: origin,
    scanned: rows.length,
    prepared: prepared.length,
    failures,
  }));
  for (const item of prepared) {
    console.log("[verse-reflections] " + item.title);
    console.log("  verse: " + item.verseText);
    console.log("  reflection: " + item.reflection);
  }
  if (prepared.length === 0) {
    console.log("[verse-reflections] Nothing prepared; every queued verse already carries a reflection.");
  }
}

main().catch((error) => {
  console.error("[verse-reflections] Failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
