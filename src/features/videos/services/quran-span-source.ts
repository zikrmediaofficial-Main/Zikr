/**
 * A Quran film's source is a span of ayahs, and the span has an id of its own.
 *
 * `quranSpanSourceId` writes `quran:94:5` for one ayah and `quran:94:5-6` for a span, and the
 * factory films spans by design: a short ayah is joined with the next complete one so the
 * narration clears the thirty-second floor on its own length. The gate that resolves a source
 * understood only the single-ayah form, so a span could not resolve, and the refusal blamed the
 * film's text — which sent the reader looking for a text problem that did not exist.
 *
 * What it cost, measured rather than estimated: of the 41 quran rows in the record, 40 are single
 * ayahs and one is a span. The span path is new, and the first span film the factory produced was
 * the one refused, at the 08:00 slot on 2026-12-19.
 *
 * This builds the source for a span: the text of every ayah in it, the measured boundaries at its
 * two ends, and the card that names the range. It is pure, so the shape can be asserted without a
 * database.
 */
import { quranAyahWindowCardText } from "./quran-ayah-windows";
import { quranSpanSourceId, type QuranVerseSpan } from "./quran-verse-span";

export type QuranSpanAyahRow = {
  ayah_number: number;
  text_ar?: string | null;
  text_uthmani?: string | null;
};

export type QuranSpanTiming = { ayahNumber: number; startMs: number; endMs: number };

export type QuranSpanSource = {
  id: string;
  category: "quran";
  title: string;
  text: string;
  sourceLabel: string;
  sourceUrl: string;
  audioUrl: string;
  window: { fromAyah: number; toAyah: number };
  audioStartMs: number;
  audioEndMs: number;
  surahId: number;
  ayahNumber: number;
  cardText: string;
};

export type QuranSpanSourceResult =
  | { ok: true; source: QuranSpanSource }
  | { ok: false; reason: "ayahs-missing" | "no-audio" | "no-timings"; message: string };

export type QuranSpanSourceInput = {
  span: QuranVerseSpan;
  ayahs: readonly QuranSpanAyahRow[];
  surahNameAr: string;
  timings: readonly QuranSpanTiming[] | undefined;
  audioUrl: string | null | undefined;
  reciterNameAr: string;
  reciterLicence: string;
  baseUrl: string;
};

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function buildQuranSpanSource(input: QuranSpanSourceInput): QuranSpanSourceResult {
  const { span } = input;
  const wanted: number[] = [];
  for (let ayah = span.fromAyah; ayah <= span.toAyah; ayah += 1) wanted.push(ayah);

  const byAyah = new Map<number, string>();
  for (const row of input.ayahs ?? []) {
    const text = clean(row?.text_uthmani) || clean(row?.text_ar);
    if (text) byAyah.set(Number(row.ayah_number), text);
  }
  const missing = wanted.filter((ayah) => !byAyah.has(ayah));
  if (missing.length > 0) {
    return {
      ok: false,
      reason: "ayahs-missing",
      message: `the span ${quranSpanSourceId(span)} is missing ayah ${missing.join(", ")} of the chapter`,
    };
  }

  if (!input.audioUrl) {
    return {
      ok: false,
      reason: "no-audio",
      message: `the chapter of ${quranSpanSourceId(span)} has no bundled recitation`,
    };
  }

  const start = input.timings?.find((entry) => entry.ayahNumber === span.fromAyah);
  const end = input.timings?.find((entry) => entry.ayahNumber === span.toAyah);
  if (!start || !end) {
    return {
      ok: false,
      reason: "no-timings",
      message: `the span ${quranSpanSourceId(span)} has no measured ayah boundaries, so it cannot be cut`,
    };
  }

  const cardText = quranAyahWindowCardText({
    surahNameAr: input.surahNameAr,
    fromAyah: span.fromAyah,
    toAyah: span.toAyah,
  });

  return {
    ok: true,
    source: {
      id: quranSpanSourceId(span),
      category: "quran",
      title: cardText,
      text: wanted.map((ayah) => byAyah.get(ayah) as string).join(" "),
      sourceLabel:
        `القرآن الكريم — سورة ${input.surahNameAr}، ${span.fromAyah === span.toAyah ? `الآية ${span.fromAyah}` : `الآيات ${span.fromAyah}-${span.toAyah}`}` +
        ` — تلاوة ${input.reciterNameAr} (${input.reciterLicence})`,
      sourceUrl: `${input.baseUrl}/${span.surahId}/${span.fromAyah}`,
      audioUrl: input.audioUrl,
      window: { fromAyah: span.fromAyah, toAyah: span.toAyah },
      audioStartMs: start.startMs,
      audioEndMs: end.endMs,
      surahId: span.surahId,
      ayahNumber: span.fromAyah,
      cardText,
    },
  };
}
