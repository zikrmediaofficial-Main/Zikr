export type SourceItem = {
  externalId: string;
  title: string | null;
  body: string | null;
  sourceUrl: string;
  metadata: Record<string, unknown>;
};

export type SourceParseSkipReason =
  | "catalog_only_source"
  | "parser_not_implemented"
  | "invalid_provider_payload"
  | "no_arabic_hadiths";

export type SourceParseOutcome =
  | { kind: "items"; items: SourceItem[] }
  | { kind: "skipped"; reason: SourceParseSkipReason };

type SunnahLanguageEntry = {
  lang?: unknown;
  body?: unknown;
  grades?: unknown;
  chapterNumber?: unknown;
  chapterTitle?: unknown;
  urn?: unknown;
};

type SunnahGrade = {
  graded_by?: unknown;
  grade?: unknown;
};

type SunnahHadithRecord = {
  collection?: unknown;
  hadithNumber?: unknown;
  hadith?: unknown;
  grades?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getSourceParserSkipReason(
  source: { parser_key: string },
): SourceParseSkipReason | null {
  if (source.parser_key === "alquran_cloud") return "catalog_only_source";
  if (source.parser_key === "quran_foundation_v4") return null;
  if (source.parser_key === "sunnah_api") return null;
  return "parser_not_implemented";
}

function parseQuranFoundationChapters(
  payload: unknown,
  retrievedAt: string,
): SourceItem[] {
  if (!isRecord(payload) || !Array.isArray(payload.chapters)) {
    throw new Error("Quran Foundation chapters response has an unexpected shape.");
  }
  if (payload.chapters.length === 0) {
    throw new Error("Quran Foundation returned an empty chapter catalog.");
  }

  return payload.chapters.map((rawChapter, index) => {
    if (!isRecord(rawChapter)) {
      throw new Error(`Quran Foundation chapter at index ${index} is invalid.`);
    }

    const id = rawChapter.id;
    const chapterId =
      typeof id === "number" && Number.isInteger(id) && id > 0
        ? String(id)
        : typeof id === "string" && /^[1-9]\d*$/.test(id)
          ? id
          : null;
    if (!chapterId) {
      throw new Error(`Quran Foundation chapter at index ${index} has no valid id.`);
    }

    const nameArabic =
      typeof rawChapter.name_arabic === "string" ? rawChapter.name_arabic.trim() : "";
    const nameSimple =
      typeof rawChapter.name_simple === "string" ? rawChapter.name_simple.trim() : "";
    const nameComplex =
      typeof rawChapter.name_complex === "string" ? rawChapter.name_complex.trim() : "";
    const title = [nameArabic || nameComplex, nameSimple]
      .filter((part, partIndex, parts) => Boolean(part) && parts.indexOf(part) === partIndex)
      .join(" — ");

    if (!title) {
      throw new Error(`Quran Foundation chapter ${chapterId} has no usable name.`);
    }

    return {
      externalId: `chapter-${chapterId}`,
      title,
      // /chapters is a metadata endpoint; Quran text is not fabricated here.
      body: null,
      sourceUrl: `https://quran.com/${chapterId}`,
      metadata: {
        provider: "quran_foundation",
        providerChapterId: Number(chapterId),
        nameArabic: nameArabic || null,
        nameSimple: nameSimple || null,
        nameComplex: nameComplex || null,
        revelationPlace:
          typeof rawChapter.revelation_place === "string"
            ? rawChapter.revelation_place
            : null,
        revelationOrder:
          typeof rawChapter.revelation_order === "number"
            ? rawChapter.revelation_order
            : null,
        versesCount:
          typeof rawChapter.verses_count === "number"
            ? rawChapter.verses_count
            : null,
        bismillahPre:
          typeof rawChapter.bismillah_pre === "boolean"
            ? rawChapter.bismillah_pre
            : null,
        pages: Array.isArray(rawChapter.pages) ? rawChapter.pages : null,
        retrievedAt,
      },
    };
  });
}

/**
 * A successful HTTP request is not an ingestion unless a reviewed parser
 * produces records that remain pending editorial review.
 */

function plainText(value: unknown, maxLength = 20_000): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function safeSegment(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const segment = String(value).trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(segment) ? segment : null;
}

function safeInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function parseSunnahItems(payload: unknown): SourceParseOutcome {
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    return { kind: "skipped", reason: "invalid_provider_payload" };
  }

  const items: SourceItem[] = [];
  for (const raw of payload.data.slice(0, 100)) {
    if (!isRecord(raw)) continue;
    const record = raw as SunnahHadithRecord;
    const collection = safeSegment(record.collection);
    const hadithNumber = safeSegment(record.hadithNumber);
    if (!collection || !hadithNumber || !Array.isArray(record.hadith)) continue;

    const arabic = (record.hadith as SunnahLanguageEntry[]).find(entry =>
      isRecord(entry) && typeof entry.lang === "string" &&
      /^(ar|ara|arabic)$/i.test(entry.lang.trim()) &&
      typeof entry.body === "string"
    );
    const body = arabic ? plainText(arabic.body) : null;
    if (!body) continue;

    // The live API reports grades on the language entry, not on the record.
    const rawGrades = Array.isArray(record.grades) && record.grades.length > 0
      ? record.grades
      : arabic && Array.isArray(arabic.grades)
        ? arabic.grades
        : [];
    const grades = Array.isArray(rawGrades)
      ? (rawGrades as SunnahGrade[]).slice(0, 12).flatMap(grade => {
          if (!isRecord(grade)) return [];
          const gradedBy = plainText(grade.graded_by, 300);
          const value = plainText(grade.grade, 120);
          return gradedBy && value ? [{ graded_by: gradedBy, grade: value }] : [];
        })
      : [];

    const chapterTitle = arabic ? plainText(arabic.chapterTitle, 500) : null;
    const chapterNumber = arabic ? plainText(arabic.chapterNumber, 80) : null;
    const urn = arabic ? safeInteger(arabic.urn) : null;
    items.push({
      externalId: `sunnah:${collection}:${hadithNumber}`,
      title: `${collection} — حديث ${hadithNumber}`,
      body,
      sourceUrl: `https://sunnah.com/${collection}:${hadithNumber}`,
      metadata: {
        provider: "Sunnah.com API",
        language: "ar",
        collection,
        hadithNumber,
        ...(chapterTitle ? { chapterTitle } : {}),
        ...(chapterNumber ? { chapterNumber } : {}),
        ...(urn !== null ? { urn } : {}),
        grades,
      },
    });
  }

  return items.length
    ? { kind: "items", items }
    : { kind: "skipped", reason: "no_arabic_hadiths" };
}

export function parseSourceItems(
  source: { parser_key: string },
  payload: unknown,
  retrievedAt: string,
): SourceParseOutcome {
  const skipReason = getSourceParserSkipReason(source);
  if (skipReason) return { kind: "skipped", reason: skipReason };

  if (source.parser_key === "quran_foundation_v4") {
    return {
      kind: "items",
      items: parseQuranFoundationChapters(payload, retrievedAt),
    };
  }
  if (source.parser_key === "sunnah_api") {
    return parseSunnahItems(payload);
  }

  return { kind: "skipped", reason: "parser_not_implemented" };
}

export type SourceAgentRunStatus = "succeeded" | "partial" | "failed";

/**
 * A run with unsupported/catalog-only sources is not a full success even when
 * no request threw. Keep the database status inside its declared CHECK set.
 */
export function getSourceAgentRunStatus(summary: {
  queued: number;
  skipped: number;
  failed: number;
}): SourceAgentRunStatus {
  if (summary.failed > 0) return summary.queued > 0 ? "partial" : "failed";
  if (summary.skipped > 0) return "partial";
  return "succeeded";
}
