/**
 * Automatic publishing for vetted-source content (owner policy, 2026-12-02:
 * no human step). The automation replaces the reviewer, not the checks: every
 * queue row is validated per content type here before anything can publish, the
 * caller writes one audit row per publish, and one admin setting turns the whole
 * path off.
 */

export type AutoPublishCandidate = {
  content_type: string;
  external_id: string;
  body: string | null;
  source_url: string;
  metadata: Record<string, unknown> | null;
};

export type PublishCheck = { name: string; passed: boolean; detail?: string };

export type PublishDecision = {
  publish: boolean;
  reason?: string;
  checks: PublishCheck[];
  verse?: { surah: number; ayah: number };
  bookSlug?: string;
  hadithNumber?: string;
  author?: string;
};

const HADITH_COLLECTION_BOOK: Record<string, string> = {
  bukhari: "bukhari",
  muslim: "muslim",
  nasai: "nasai",
  abudawud: "abudawud",
  tirmidhi: "tirmidhi",
  ibnmajah: "ibnmajah",
  malik: "muwatta",
  ahmad: "ahmad",
  darimi: "darimi",
};

const ARABIC_LETTER = /[\u0621-\u064A]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Strips diacritics, tatweel and Quranic annotation marks so two editions compare. */
export function normalizeArabic(value: string): string {
  return value
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    // Alef wasla, madda and hamza forms all compare as a bare alef.
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/[^\u0621-\u064A\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseVerseKey(externalId: string): { surah: number; ayah: number } | null {
  const match = /^qf:verse:(\d{1,3}):(\d{1,3})$/.exec(externalId);
  if (!match) return null;
  const surah = Number(match[1]);
  const ayah = Number(match[2]);
  return surah >= 1 && surah <= 114 && ayah >= 1 ? { surah, ayah } : null;
}

export function parseTafsirKey(externalId: string): { resource: number; surah: number; ayah: number } | null {
  const match = /^qf:tafsir:(\d{1,4}):(\d{1,3}):(\d{1,3})$/.exec(externalId);
  if (!match) return null;
  const surah = Number(match[2]);
  const ayah = Number(match[3]);
  return surah >= 1 && surah <= 114 && ayah >= 1 ? { resource: Number(match[1]), surah, ayah } : null;
}

export function hadithBookSlug(collection: unknown): string | null {
  if (typeof collection !== "string") return null;
  return HADITH_COLLECTION_BOOK[collection.trim().toLowerCase()] ?? null;
}

/** Turns the first failed check into the reason the row stays unpublished. */
function blockingReason(checks: PublishCheck[]): string | null {
  const failed = checks.find((check) => !check.passed);
  if (!failed) return null;
  if (failed.name === "arabic_text") return "invalid_arabic_text";
  if (failed.name === "source_attribution") return "invalid_source_url";
  return failed.name;
}

function sourceUrlCheck(candidate: AutoPublishCandidate): PublishCheck {
  try {
    const url = new URL(candidate.source_url);
    return { name: "source_attribution", passed: url.protocol === "https:" && url.hostname.length > 0 };
  } catch {
    return { name: "source_attribution", passed: false, detail: "source_url is not a valid URL" };
  }
}

function bodyCheck(candidate: AutoPublishCandidate, minimumLength: number): PublishCheck {
  const body = (candidate.body ?? "").trim();
  return {
    name: "arabic_text",
    passed: body.length >= minimumLength && ARABIC_LETTER.test(body),
    detail: body.length >= minimumLength ? undefined : "body is empty or too short",
  };
}

/**
 * A Quran verse publishes as an attestation: the canonical text is never
 * overwritten by an agent, it must match what is already published.
 */
export function decideQuranPublish(
  candidate: AutoPublishCandidate,
  canonical: { textUthmani: string | null; textAr: string | null } | null,
): PublishDecision {
  const checks: PublishCheck[] = [bodyCheck(candidate, 3), sourceUrlCheck(candidate)];
  const key = parseVerseKey(candidate.external_id);
  checks.push({ name: "verse_reference", passed: key !== null });
  if (!key) return { publish: false, reason: "invalid_verse_reference", checks };
  checks.push({ name: "canonical_verse_exists", passed: canonical !== null });
  if (!canonical) return { publish: false, reason: "canonical_verse_missing", checks, verse: key };
  const expected = normalizeArabic(canonical.textUthmani ?? canonical.textAr ?? "");
  const actual = normalizeArabic(candidate.body ?? "");
  const matches = expected.length > 0 && expected === actual;
  checks.push({ name: "matches_canonical_text", passed: matches, detail: matches ? undefined : "queued text differs from the published verse" });
  if (!matches) return { publish: false, reason: "canonical_text_mismatch", checks, verse: key };
  const blocked = blockingReason(checks);
  if (blocked) return { publish: false, reason: blocked, checks, verse: key };
  return { publish: true, checks, verse: key };
}

export function decideTafsirPublish(candidate: AutoPublishCandidate): PublishDecision {
  const checks: PublishCheck[] = [bodyCheck(candidate, 20), sourceUrlCheck(candidate)];
  const key = parseTafsirKey(candidate.external_id);
  checks.push({ name: "tafsir_reference", passed: key !== null });
  if (!key) return { publish: false, reason: "invalid_tafsir_reference", checks };
  const metadata = isRecord(candidate.metadata) ? candidate.metadata : {};
  const author = typeof metadata.authorName === "string" && metadata.authorName.trim().length > 0
    ? metadata.authorName.trim()
    : typeof metadata.resourceName === "string" ? metadata.resourceName.trim() : "";
  checks.push({ name: "tafsir_author", passed: author.length > 0 });
  if (!author) return { publish: false, reason: "missing_tafsir_author", checks, verse: key };
  const blocked = blockingReason(checks);
  if (blocked) return { publish: false, reason: blocked, checks, verse: key };
  return { publish: true, checks, verse: key, author };
}

export function decideHadithPublish(candidate: AutoPublishCandidate): PublishDecision {
  const checks: PublishCheck[] = [bodyCheck(candidate, 10), sourceUrlCheck(candidate)];
  const metadata = isRecord(candidate.metadata) ? candidate.metadata : {};
  const bookSlug = hadithBookSlug(metadata.collection);
  checks.push({ name: "hadith_book", passed: bookSlug !== null });
  const hadithNumber = typeof metadata.hadithNumber === "string" ? metadata.hadithNumber.trim() : "";
  checks.push({ name: "hadith_number", passed: hadithNumber.length > 0 });
  const grades = Array.isArray(metadata.grades) ? metadata.grades : [];
  const grade = grades
    .map((entry) => (isRecord(entry) && typeof entry.grade === "string" ? entry.grade.trim() : ""))
    .find((value) => value.length > 0);
  checks.push({ name: "hadith_grade", passed: Boolean(grade), detail: grade ? undefined : "the source did not provide a grade" });
  if (!bookSlug || !hadithNumber || !grade) {
    return { publish: false, reason: !bookSlug ? "unknown_hadith_book" : !hadithNumber ? "missing_hadith_number" : "missing_hadith_grade", checks };
  }
  const blocked = blockingReason(checks);
  if (blocked) return { publish: false, reason: blocked, checks };
  return { publish: true, checks, bookSlug, hadithNumber };
}

export function decideAutoPublish(
  candidate: AutoPublishCandidate,
  canonical?: { textUthmani: string | null; textAr: string | null } | null,
): PublishDecision {
  if (candidate.content_type === "quran") return decideQuranPublish(candidate, canonical ?? null);
  if (candidate.content_type === "tafsir") return decideTafsirPublish(candidate);
  if (candidate.content_type === "hadith") return decideHadithPublish(candidate);
  return {
    publish: false,
    reason: "unsupported_content_type",
    checks: [{ name: "content_type", passed: false, detail: candidate.content_type }],
  };
}
