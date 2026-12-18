import { QURAN_CREDIT_TERMS_CHECKED_AT, QURAN_CREDIT_TERMS_URL, verseCaptionCredit } from "./verse-caption";
import { QURAN_TEXT_CREDIT_PATTERN, QURAN_TEXT_SOURCE, quranTextCreditAr } from "./quran-text-credit";
import { QURAN_VIDEO_RECITERS, quranReciterArabicNameForCode } from "@/features/videos/services/quran-reciter";
import { BUNDLED_QURAN_RECITER, bundledQuranCaptionCredit } from "@/features/videos/services/bundled-quran-audio";

export { QURAN_CREDIT_TERMS_CHECKED_AT, QURAN_CREDIT_TERMS_URL };

/**
 * A missing credit on a Quran recitation is a licence breach, not a cosmetic defect, so the
 * publish path holds the row rather than shipping it. Only quran_video rows are checked: adhkar,
 * hadith and dua videos cite sunnah.com and are outside these terms.
 *
 * The caption is the obligation we can enforce in code. Whether the audio is licensed is a fact
 * about the build and is recorded per row, not per caption, so nothing here calls a video
 * compliant.
 *
 * TWO LICENCES, TWO CREDITS, and this guard now asks for both. The recitation is Quran Foundation's
 * (or, for a bundled film, Aaqib Azeez CC0) and the TEXT is Tanzil's under CC BY 3.0 - recorded in
 * public/quran/NOTICE.md and enforced nowhere until 2026-12-18. A film that renders Tanzil text and
 * credits nobody breaches the licence quietly, and the cost of fixing it grows with the number of
 * films already out, so the text credit is checked here rather than trusted to a comment.
 */
const ORGANISATION = /quran\s*foundation|quran\.foundation|مؤسسة\s*القرآن/i;
// The label has to start a segment. Without that, the organisation line's own opening words
// ("النص والتلاوة: Quran data provided by ...") satisfy this check and a caption that names no
// reciter at all passes as if it named one. Caught by the test that holds a no-name caption.
const RECITER = /(?:^|[.·]\s*)(?:القارئ|تلاوة|reciter|recitation)\s*[:：]/iu;
/** The CC0 reciter the bundled chapters use, by either of the names a caption may carry. */
const BUNDLED_RECITER_NAME = /عاقب\s*عزيز|Aaqib\s*Azeez/iu;

export function isQuranContentType(contentType: string | null | undefined): boolean {
  return typeof contentType === "string" && contentType.trim() === "quran_video";
}

/**
 * Null when the caption credits the text, otherwise a short reason.
 *
 * Separate from the recitation check because the two obligations have different owners: the recitation belongs to
 * whoever recorded it, and the text belongs to Tanzil under CC BY 3.0 on every single quran film. A bundled film
 * credits Aaqib Azeez and never Quran Foundation, so the organisation check does not apply to it - but the text
 * check does.
 */
export function describeMissingTextCredit(caption: string | null | undefined): string | null {
  const text = (caption ?? "").trim();
  if (QURAN_TEXT_CREDIT_PATTERN.test(text)) return null;
  return `caption does not credit ${QURAN_TEXT_SOURCE.name} for the text, which CC BY 3.0 requires`;
}

/**
 * Null when a bundled film's caption carries the credits it owes, otherwise a short reason.
 *
 * A bundled film owes two parties and neither is Quran Foundation: the recording is Aaqib Azeez CC0 and the text
 * is Tanzil CC BY 3.0. Checking it with the Quran Foundation rule would demand a credit that would be false, which
 * is why this is a separate rule rather than a branch inside that one.
 */
export function describeMissingBundledCredit(caption: string | null | undefined): string | null {
  const text = (caption ?? "").trim();
  if (!BUNDLED_RECITER_NAME.test(text)) return "caption does not credit the reciter";
  return describeMissingTextCredit(text);
}

/** Null when the caption carries both credits, otherwise a short reason. */
export function describeMissingQuranCredit(
  caption: string | null | undefined,
  contentType: string | null | undefined,
): string | null {
  if (!isQuranContentType(contentType)) return null;
  const text = (caption ?? "").trim();
  if (!text) return "caption is empty";
  if (!ORGANISATION.test(text)) return "caption does not credit Quran Foundation";
  if (!RECITER.test(text)) return "caption does not credit the reciter";
  if (!QURAN_TEXT_CREDIT_PATTERN.test(text)) {
    return describeMissingTextCredit(text) ?? "caption does not credit Tanzil for the text";
  }
  return null;
}

/**
 * The reciter code an audio URL names, or null when the URL is not Quran Foundation audio.
 *
 * Matched against the catalogue's own baseUrls rather than by taking the first path segment: the
 * mirrors host carries the reciter in the second segment and with a bitrate suffix
 * (mirrors.quranicaudio.com/everyayah/Husary_64kbps/...), so a first-segment rule reads
 * "everyayah" and names nobody. The table already knows every path, so this is a lookup.
 * The longest matching baseUrl wins, so a base path that is a prefix of another cannot shadow it.
 */
export function reciterCodeFromAudioUrl(url: string | null | undefined): string | null {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return null;
  let best: { code: string; baseUrl: string } | null = null;
  for (const reciter of QURAN_VIDEO_RECITERS) {
    if (!value.startsWith(reciter.baseUrl)) continue;
    if (!best || reciter.baseUrl.length > best.baseUrl.length) best = reciter;
  }
  return best ? best.code : null;
}

/**
 * Null when the caption names the reciter the audio actually plays, otherwise a short reason.
 *
 * A populated field is not the same as a true one. On 2026-12-13, 15 of 22 published Quran rows
 * carried a reciterCode naming a man who is not on the recording, because contentAudioUrl is read
 * first and the reciter branch only runs when it is empty; every one of those rows was Alafasy
 * audio. A guard that only asks whether the field is populated passes all fifteen.
 */
export function describeReciterMismatch(input: {
  caption: string | null | undefined;
  audioUrls: Array<string | null | undefined>;
  metadataReciter?: string | null;
}): string | null {
  const codes = new Set(
    input.audioUrls.map(reciterCodeFromAudioUrl).filter((code): code is string => Boolean(code)),
  );
  if (codes.size === 0) {
    return "the audio URL names no known Quran Foundation host, so the credit cannot be tied to the audio";
  }
  if (codes.size > 1) {
    return `the audio URLs name more than one reciter (${[...codes].join(", ")})`;
  }
  const code = [...codes][0]!;
  const nameAr = quranReciterArabicNameForCode(code);
  if (!nameAr) return `the audio names reciter "${code}", which is not in the verified catalogue`;
  const caption = input.caption ?? "";
  if (!caption.includes(nameAr)) return `the caption does not name the reciter on the audio (${nameAr})`;
  const declared = (input.metadataReciter ?? "").trim();
  if (declared && declared.toLowerCase() !== code.toLowerCase()) {
    return `the row says reciter "${declared}" but the audio is ${code}`;
  }
  return null;
}

export type QuranCreditOutcome =
  | { status: "ok"; caption: string; unverified?: string }
  | { status: "repaired"; caption: string; metadataReciter: string; previous: string; reason: string }
  | {
      status: "escalate";
      kind: "audio_outside_registry" | "mixed_reciters" | "unknown_reciter_code" | "unrepairable";
      reason: string;
    };

/** Lines that are a credit or a source citation rather than the video's own words. */
// A credit line, not the source citation. «المصدر: https://quran.com/13/10» says where the verse is, which
// is true and useful, and a repair that removes false claims has no business removing it.
const CREDIT_LINE = /^(?:النص والتلاوة|التلاوة|النص من|النص القرآني|النص|تلاوة|القارئ)\s*[:：]/u;
/** Just the text-source line, so a repair replaces it rather than printing it twice. */
const TEXT_CREDIT_LINE = /^النص\s*[:：]/u;

/**
 * Repair the credit when the row knows the answer, and escalate only when the row itself is
 * wrong. A gate that stops a bad row is half the job: a row whose facts are already correct should
 * not need a person, because the caption is what is wrong and the caption can be composed from the
 * row. Every value written here comes from the row's audio URL or the verified reciter catalogue,
 * which is why the repair cannot invent a name.
 *
 * The repair is verified before it is trusted, so a bug in the repair holds the row rather than
 * publishing it. The credit-shaped lines are stripped and replaced, so repeated repairs cannot
 * accumulate or drift, and the video's own text is untouched.
 */
export function repairQuranCredit(input: {
  caption: string | null | undefined;
  audioUrls: Array<string | null | undefined>;
  metadataReciter?: string | null;
}): QuranCreditOutcome {
  const body = (input.caption ?? "").trim();
  const codes = new Set(
    input.audioUrls.map(reciterCodeFromAudioUrl).filter((code): code is string => Boolean(code)),
  );

  // No audio URL on the row is not a reason to stop a publish. Rows queued before the enqueue
  // path recorded one carry no audio URL at all, and holding every one of them would stop the
  // pipeline on a caption nobody has shown to be wrong: the rule is that publishing never stops.
  // The row is published unchanged and the gap is recorded, so it is countable rather than silent.
  //
  // The TEXT credit is still checked here. A bundled film's audio is not Quran Foundation's, so the
  // recitation half of the guard has nothing to compare against - but the text it renders is Tanzil's
  // under CC BY 3.0 on every film, and that obligation does not depend on who recorded the audio.
  if (codes.size === 0) {
    const missingText = describeMissingTextCredit(body);
    if (!missingText) {
      return {
        status: "ok",
        caption: body,
        unverified:
          "the row records no Quran Foundation audio URL, so the credit cannot be tied to the audio; the caption is published as it stands",
      };
    }
    // The line these rows actually carry is the combined one, «النص والتلاوة: Quran data provided by
    // Quran Foundation (quran.com)»: one sentence making two claims, one false and one this row gives us
    // no evidence against. It is split rather than deleted. The recitation claim stays word for word and
    // only its label narrows from «النص والتلاوة» to «التلاوة»; the text claim moves to the Tanzil line.
    // Nothing is invented, nothing true is removed, and the source citation is untouched.
    const kept = body
      .split("\n")
      .map((line) =>
        line.trim().replace(/^النص والتلاوة(\s*[:：])/u, "التلاوة$1"),
      )
      .filter((line) => !TEXT_CREDIT_LINE.test(line.trim()))
      .join("\n")
      .trim();
    return {
      status: "repaired",
      caption: kept ? `${kept}\n\n${quranTextCreditAr()}` : quranTextCreditAr(),
      metadataReciter: (input.metadataReciter ?? "").trim(),
      previous: body,
      reason: missingText,
    };
  }
  if (codes.size > 1) {
    return {
      status: "escalate",
      kind: "mixed_reciters",
      reason: `the audio URLs name more than one reciter (${[...codes].join(", ")}); a repaired caption would hide it`,
    };
  }

  const code = [...codes][0]!;
  const bundled = code === BUNDLED_QURAN_RECITER.code;
  const nameAr = quranReciterArabicNameForCode(code);
  if (!nameAr) {
    return {
      status: "escalate",
      kind: "unknown_reciter_code",
      reason: `the audio names reciter "${code}", which is not in the verified catalogue, so no Arabic credit can be composed`,
    };
  }

  const missing = bundled ? describeMissingBundledCredit(body) : describeMissingQuranCredit(body, "quran_video");
  const mismatch = describeReciterMismatch({
    caption: body,
    audioUrls: input.audioUrls,
    metadataReciter: input.metadataReciter,
  });
  if (!missing && !mismatch) return { status: "ok", caption: body };

  // The bundled recitation is CC0 and owes no Quran Foundation credit, so the repair composes the bundled line
  // rather than the Quran Foundation one. Writing the other would credit a party that is not on the recording.
  const credit = bundled ? bundledQuranCaptionCredit() : verseCaptionCredit(nameAr);
  const kept = body
    .split("\n")
    .filter((line) => !CREDIT_LINE.test(line.trim()))
    .join("\n")
    .trim();
  const repaired = kept ? `${kept}\n\n${credit}` : credit;

  // Verify the repair before it is trusted. A repair that fails its own check is a bug in the
  // repair, and a bug must hold the row, not publish it.
  const stillMissing = bundled ? describeMissingBundledCredit(repaired) : describeMissingQuranCredit(repaired, "quran_video");
  const stillWrong = describeReciterMismatch({
    caption: repaired,
    audioUrls: input.audioUrls,
    metadataReciter: code,
  });
  if (stillMissing || stillWrong) {
    return {
      status: "escalate",
      kind: "unrepairable",
      reason: `the repaired caption still fails its check (${stillMissing ?? stillWrong})`,
    };
  }

  return {
    status: "repaired",
    caption: repaired,
    metadataReciter: code,
    previous: body,
    reason: missing ?? mismatch ?? "credit line rebuilt",
  };
}

// What counts as a covered source for a row's recitation.
//
// The two public Quran audio hosts were the whole list, and the check then read a bundled asset as
// an uncovered one: `bundled-quran://surah/103` has the hostname "surah", so it failed a test
// written to catch audio that came from nowhere. These rows were bundled from Wikimedia Commons
// under CC0 1.0 and every one of them carries its attribution on the row - reciterSource,
// reciterNameEn, reciterLicence, reciterLicenceUrl and sourceLabel all name the reciter and the
// licence. So the gate's intent is satisfied: a covered source and a credit that travels with the
// row. Wikimedia Commons joins the list because it is where the bundle came from, and the app's own
// scheme is covered because those assets are that bundle. A row naming any other host still
// defers; widening the list is not the same as removing the check.
const COVERED_AUDIO_HOST = /(?:^|\.)(?:verses\.quran\.com|mirrors\.quranicaudio\.com|wikimedia\.org)$/i;
const COVERED_AUDIO_PROTOCOL = "bundled-quran:";

export type SlotPreflight =
  | { status: "publish" }
  | { status: "defer"; kind: "audio_needs_refetch" | "render_unchanged"; reason: string };

/**
 * Never spend a slot on a row that would waste it. The default is publish: a held slot is a
 * stopped publish, and the user's rule is that publishing must never stop. It defers only when
 * publishing the row would cost something for no gain, and it says which slot and why in one line.
 */
export function preflightSlot(input: {
  contentType: string | null | undefined;
  audioUrls: Array<string | null | undefined>;
  sourceHash?: string | null;
  lastPublishedSourceHash?: string | null;
}): SlotPreflight {
  // The render is byte-identical to what was last published from this source, so the slot would
  // upload the same film again. On 2026-12-12 يونس went out three times and nothing noticed.
  const sourceHash = (input.sourceHash ?? "").trim();
  const lastHash = (input.lastPublishedSourceHash ?? "").trim();
  if (sourceHash && lastHash && sourceHash === lastHash) {
    return {
      status: "defer",
      kind: "render_unchanged",
      reason: `the rendered file is unchanged from the last publish of this source (${sourceHash.slice(0, 12)})`,
    };
  }

  // A Quran row whose audio is not on a covered host cannot be published with a true credit and
  // would have to be fetched again, so defer the slot instead of spending it on a render that has
  // to be redone.
  if (isQuranContentType(input.contentType)) {
    const covered = input.audioUrls.some((url) => {
      if (!url) return false;
      try {
        const parsed = new URL(url);
        if (parsed.protocol === COVERED_AUDIO_PROTOCOL) return true;
        return COVERED_AUDIO_HOST.test(parsed.hostname);
      } catch {
        return false;
      }
    });
    // Defer only when the row names an audio host that is not covered: then the recording really
    // does have to be re-fetched. A row with no audio URL at all is a row queued before the enqueue
    // path recorded one, and deferring those would stop every quran slot for a fact the row simply
    // does not carry.
    const hasAnyAudioUrl = input.audioUrls.some((url) => Boolean(url && String(url).trim()));
    if (hasAnyAudioUrl && !covered) {
      return {
        status: "defer",
        kind: "audio_needs_refetch",
        reason:
          "the row's audio is not on a covered host, so the recording has to be re-fetched before this slot can publish it",
      };
    }
  }

  return { status: "publish" };
}
