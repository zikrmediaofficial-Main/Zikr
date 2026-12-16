/**
 * A curated entry does not carry its own text. It points at a row in the corpus, and the text is read
 * from there.
 *
 * Why: eleven published adhkar videos narrated a production brief because the curated file's `text`
 * field held a description of the video rather than the dhikr. Two places also held the same copy, so
 * fixing one left the other publishing. If the text is never copied, it cannot disagree with itself and
 * there is nowhere for a brief to sit.
 *
 * The resolver takes its readers as arguments rather than importing them, so it can be tested without a
 * database and so the worker decides where a hadith, an ayah or a dua comes from. An entry that cannot
 * resolve is refused with a reason that names it - the same refusal path the narration guard writes, now
 * meaning "this entry has no real source" rather than "this text looks like a note".
 */

export type CuratedSourceRef =
  | { kind: "hadith"; id: string }
  | { kind: "quran"; surah: number; ayah: number }
  /**
   * A story spans more than one verse, so its reference is a span. Pointing a story at a single ayah
   * produces a video that claims to tell the story of Musa and reads one line of it - the caption would
   * be true and the video would not be.
   *
   * The span has to be the range the entry actually covers, read against the surah. A span that starts
   * or ends in the wrong place is worse than one ayah, because it looks complete.
   */
  | { kind: "quran-range"; surah: number; fromAyah: number; toAyah: number }
  | { kind: "dua"; id: string };

export type ResolvedNarration = {
  text: string;
  sourceUrl: string;
  sourceLabel: string;
  grade?: string | null;
  /**
   * The corpus row the text came from. Carried because two things downstream need it: the per-video page
   * has to name the row to fix when the text is wrong, and a source-level claim on duplicates has to key
   * on the row rather than on the curated entry's id.
   */
  sourceRowId: string;
};

export type ResolveReaders = {
  hadith: (id: string) => Promise<{ text: string; ref: string | null; grade: string | null } | null>;
  /**
   * The adhkar corpus, addressed by category and a distinctive phrase.
   *
   * Two mechanisms answer "where does this text come from", and both are live: a `sourceRef` names a
   * corpus row by id, and a `corpus` pointer names a phrase inside the bundled adhkar data. The second
   * is how the six editorial topics became the dhikr itself, so a pointer to it counts as a reference
   * and an entry carrying one is narratable. An entry carrying neither is still refused, by name.
   */
  corpus: (category: string, includes: string) => Promise<{ text: string; sourceLabel: string | null; sourceUrl: string | null; rowId: string } | null>;
  quran: (surah: number, ayah: number) => Promise<{ text: string } | null>;
  /** The verses of a span, in mushaf order, already joined the way they are narrated. */
  quranRange: (surah: number, fromAyah: number, toAyah: number) => Promise<{ text: string; ayahCount: number } | null>;
  dua: (id: string) => Promise<{ text: string; sourceUrl: string | null; sourceLabel: string | null } | null>;
};

export type ResolveResult =
  | { ok: true; narration: ResolvedNarration }
  | { ok: false; reasonAr: string };

export async function resolveCuratedNarration(
  entry: { id: string; sourceRef?: CuratedSourceRef | null; sourceUrl?: string; corpus?: { category: string; includes: string } | null },
  readers: ResolveReaders,
): Promise<ResolveResult> {
  const ref = entry.sourceRef;
  if (!ref && entry.corpus) {
    const row = await readers.corpus(entry.corpus.category, entry.corpus.includes);
    if (!row || !row.text.trim()) {
      return {
        ok: false,
        reasonAr: `الصف «${entry.id}» يشير إلى عبارة غير موجودة في مكتبة الأذكار (${entry.corpus.includes}).`,
      };
    }
    return {
      ok: true,
      narration: {
        text: row.text,
        sourceUrl: row.sourceUrl ?? entry.sourceUrl ?? "",
        sourceLabel: row.sourceLabel ?? "",
        sourceRowId: row.rowId,
      },
    };
  }
  if (!ref) {
    return {
      ok: false,
      reasonAr: `الصف «${entry.id}» لا يشير إلى مصدر في المكتبة، فلا يوجد نص يُقرأ. أضف مرجعًا (حديث أو آية أو دعاء) ثم أعد المحاولة.`,
    };
  }

  if (ref.kind === "hadith") {
    const row = await readers.hadith(ref.id);
    if (!row || !row.text.trim()) {
      return { ok: false, reasonAr: `الصف «${entry.id}» يشير إلى حديث غير موجود في المكتبة (${ref.id}).` };
    }
    return {
      ok: true,
      narration: {
        text: row.text,
        // Not built from row.ref: every one of the 36,370 published hadiths carries a human label there
        // ("صحيح مسلم — hadith-api (عن sunnah.com)"), so a URL built from it points at nothing. The caller
        // supplies a link it can actually resolve; this fallback is the site root rather than a guess.
        sourceUrl: entry.sourceUrl ?? "",
        sourceLabel: row.ref ? `السنة النبوية — ${row.ref}` : "السنة النبوية",
        grade: row.grade,
        sourceRowId: ref.id,
      },
    };
  }

  if (ref.kind === "quran") {
    const row = await readers.quran(ref.surah, ref.ayah);
    if (!row || !row.text.trim()) {
      return { ok: false, reasonAr: `الصف «${entry.id}» يشير إلى آية غير موجودة (${ref.surah}:${ref.ayah}).` };
    }
    return {
      ok: true,
      narration: {
        text: row.text,
        sourceUrl: `https://quran.com/${ref.surah}/${ref.ayah}`,
        sourceLabel: `القرآن الكريم — سورة ${ref.surah}، الآية ${ref.ayah}`,
        grade: null,
        sourceRowId: `${ref.surah}:${ref.ayah}`,
      },
    };
  }

  if (ref.kind === "quran-range") {
    const from = Math.min(ref.fromAyah, ref.toAyah);
    const to = Math.max(ref.fromAyah, ref.toAyah);
    const row = await readers.quranRange(ref.surah, from, to);
    if (!row || !row.text.trim()) {
      return { ok: false, reasonAr: `الصف «${entry.id}» يشير إلى نطاق آيات غير موجود (${ref.surah}:${from}-${to}).` };
    }
    // A short read is a refusal, not a narration: a span that loses verses mid-way narrates a story with
    // a hole in it, and the hole is invisible to whoever watches the video.
    if (row.ayahCount !== to - from + 1) {
      return {
        ok: false,
        reasonAr: `الصف «${entry.id}» يغطي ${ref.surah}:${from}-${to} أي ${to - from + 1} آية، لكن المكتبة أعادت ${row.ayahCount}. لا يُقرأ نطاق ناقص.`,
      };
    }
    return {
      ok: true,
      narration: {
        text: row.text,
        sourceUrl: `https://quran.com/${ref.surah}?startingVerse=${from}`,
        sourceLabel: `القرآن الكريم — سورة ${ref.surah}، الآيات ${from}–${to}`,
        grade: null,
        sourceRowId: `${ref.surah}:${from}-${to}`,
      },
    };
  }

  const row = await readers.dua(ref.id);
  if (!row || !row.text.trim()) {
    return { ok: false, reasonAr: `الصف «${entry.id}» يشير إلى دعاء غير موجود في المكتبة (${ref.id}).` };
  }
  return {
    ok: true,
    narration: {
      text: row.text,
      sourceUrl: row.sourceUrl ?? entry.sourceUrl ?? "https://zikrmediaofficial.dpdns.org/dua",
      sourceLabel: row.sourceLabel ?? "دعاء من مكتبة ذِكر",
      grade: null,
      sourceRowId: ref.id,
    },
  };
}
