/**
 * Writes the declaration an existing row never made, so the publish gate can stop inferring one.
 *
 * The publish gate used to derive a recitation source from a row's audio URL and treat the derivation as
 * the declaration. That is an inference about a legal fact - whether we hold a licence for the recording -
 * and an inference is the answer that looks right for a year and then does not. The rule from 2026-12-22:
 * an undeclared row is refused, and the repair for an existing undeclared row is to declare it.
 *
 * This module changes no verdict and nothing on the publish path calls it. It answers one question for a
 * repair pass: what declaration does this row's own audio name, and how was it established? A row repaired
 * this way carries `recitationDeclarationDerivedFrom` and `recitationDeclarationDerivedAt`, so it says
 * "derived from the audio URL on this date" rather than pretending a person typed it.
 *
 * The chapter-disagreement check lives here rather than in the gate because it is a question about whether
 * a derivation may be trusted: when the audio names one chapter and the row's verse field names another,
 * the row is not under-declared, it is wrong, and neither value can be written as a declaration.
 */
import { audioProvenanceFromRecord, filmAudioScope } from "../../media/services/video-audio-source";
import {
  APPROVED_RECITATION_SOURCE_IDS,
  chaptersFromAudioUrls,
  chaptersFromVerseFields,
  recitationSourceFromAudioUrls,
  statesItsRecitation,
} from "./recitation-approval";

export type RecitationDeclarationRepair =
  | { kind: "already-declared"; sourceId: string | null }
  | { kind: "declares-no-recitation" }
  | {
      kind: "write";
      declaration: {
        recitationSourceId?: string;
        recitationChapters?: number[];
        hasRecitation?: false;
        recitationDeclarationDerivedFrom: "audio-url" | "no-audio" | "narration-provenance";
        recitationDeclarationDerivedAt: string;
      };
    }
  | { kind: "unresolved"; code: RecitationRepairUnresolvedCode; reason: string };

/** Why a row could not be declared. The census groups by this, so a rights gap is not mistaken for a
 *  classification gap. */
export type RecitationRepairUnresolvedCode =
  | "unregistered-audio"
  | "chapter-disagreement"
  | "no-chapter";

/**
 * Every audio URL a row records, from its request content and from the queue row's own metadata.
 *
 * RECORDED DEFECT, 2026-12-23, not fixed: `video_generation_requests` has no `metadata` column at
 * all. Every caller on that table passes undefined for the second argument, so this function's
 * metadata half has never read anything in production and cannot. It does no harm today - the
 * content half is where the audio lives on that table, and the census of 156 rows was classified
 * exactly the way the content-only predicate classifies them - but the next person to add a
 * metadata field will read this signature and assume the module was already reading one. Check
 * the table before adding the field; the read is written, the column is not.
 */
export function audioUrlsOfRow(
  content: Record<string, unknown> | null | undefined,
  metadata: Record<string, unknown> | null | undefined,
): string[] {
  const values: unknown[] = [content?.audioUrl, metadata?.audioUrl];
  for (const holder of [content, metadata]) {
    const declared = holder?.recitationAudioUrls;
    if (Array.isArray(declared)) values.push(...declared);
  }
  const urls: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const url = value.trim();
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/**
 * What to write on a row that states nothing, or why nothing can be written.
 *
 * `now` is passed in rather than read here so the same row produces the same answer twice and a dry run
 * can be compared with the write that follows it.
 */
export function repairDeclarationForRow(input: {
  content: Record<string, unknown> | null | undefined;
  metadata?: Record<string, unknown> | null | undefined;
  now: string;
}): RecitationDeclarationRepair {
  const content = input.content ?? null;
  const metadata = input.metadata ?? null;

  // Precedence, and it is the trigger's own rule rather than a choice here: `hasRecitation: false` is a
  // complete answer to "does this row state its recitation", so a row that says it carries none is counted
  // as declaring no recitation even though `statesItsRecitation` also calls that state answered. Reading it
  // the other way would file every silent row under "already declared" in the census, which is the number
  // that decides how many rows the tightened gate will refuse.
  if (content?.hasRecitation === false || metadata?.hasRecitation === false) {
    return { kind: "declares-no-recitation" };
  }
  const declared = statesItsRecitation(content);
  if (declared.states) {
    const sourceId = typeof content?.recitationSourceId === "string" ? content.recitationSourceId.trim() : "";
    return { kind: "already-declared", sourceId: sourceId || null };
  }

  const urls = audioUrlsOfRow(content, metadata);
  if (urls.length === 0) {
    // Nothing plays, so there is no recording to license. This is the one case where "no recitation" is a
    // fact rather than a shrug, and it is written as such so the row can state it.
    return {
      kind: "write",
      declaration: {
        hasRecitation: false,
        recitationDeclarationDerivedFrom: "no-audio",
        recitationDeclarationDerivedAt: input.now,
      },
    };
  }

  // Audio that plays and is not a recitation is a different fact from audio that plays and cannot be
  // identified. Our own voice step's narration is the first: there is no recording and so no licence, and the
  // row's provenance says so in a value the producing step wrote. Filing it as unresolved would make the
  // tightening refuse every narration film that is behaving correctly.
  const provenance = audioProvenanceFromRecord((content?.audio as Record<string, unknown> | undefined) ?? null)
    ?? audioProvenanceFromRecord((metadata?.audio as Record<string, unknown> | undefined) ?? null);
  const scope = filmAudioScope({ sourceId: content?.recitationSourceId, urls, provenance });
  if (scope.kind === "narration") {
    return {
      kind: "write",
      declaration: {
        hasRecitation: false,
        recitationDeclarationDerivedFrom: "narration-provenance",
        recitationDeclarationDerivedAt: input.now,
      },
    };
  }

  const sourceId = recitationSourceFromAudioUrls(urls);
  if (!sourceId) {
    return {
      kind: "unresolved",
      code: "unregistered-audio",
      reason: "the row's audio does not name a source the register records: " + urls.join(", "),
    };
  }
  // A guard, not a fourth outcome. The derivation reads its ids out of the register's own host map, so an id
  // it returns is a register id by construction and this should be unreachable - it exists for the case where
  // the generated register module and the register's source file drift apart between builds. It reports
  // `unregistered-audio` rather than a code of its own, because a code no fixture can produce is a code the
  // census would always show as zero and a reader would learn to ignore.
  if (!APPROVED_RECITATION_SOURCE_IDS.has(sourceId)) {
    return {
      kind: "unresolved",
      code: "unregistered-audio",
      reason: "the audio resolves to '" + sourceId + "', which this build's register does not hold",
    };
  }

  const urlChapters = chaptersFromAudioUrls(urls);
  const fieldChapters = chaptersFromVerseFields(content) ?? chaptersFromVerseFields(metadata);
  if (
    urlChapters &&
    fieldChapters &&
    (urlChapters.length !== fieldChapters.length ||
      urlChapters.some((chapter, index) => chapter !== fieldChapters[index]))
  ) {
    return {
      kind: "unresolved",
      code: "chapter-disagreement",
      reason:
        "the audio names chapter " + urlChapters.join(", ") + " but the row's verse field names chapter " +
        fieldChapters.join(", ") + "; one of them is wrong and neither can be written as a declaration",
    };
  }
  const chapters = urlChapters ?? fieldChapters;
  if (!chapters || chapters.length === 0) {
    return {
      kind: "unresolved",
      code: "no-chapter",
      reason: "the audio resolves to '" + sourceId + "' but names no chapter, so the band cannot be checked",
    };
  }

  return {
    kind: "write",
    declaration: {
      recitationSourceId: sourceId,
      recitationChapters: chapters,
      recitationDeclarationDerivedFrom: "audio-url",
      recitationDeclarationDerivedAt: input.now,
    },
  };
}
