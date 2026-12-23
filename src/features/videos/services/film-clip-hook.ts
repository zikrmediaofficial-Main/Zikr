/**
 * The clip step of a film's production: a film is not finished until its clips exist.
 *
 * A film is cut the moment it is rendered, from the film itself, because that is the only time both of the
 * things a cut needs are still at hand: the page plan the renderer used (so a cut lands between two verses
 * and never inside one) and the master file (so the cut lands on silence, not on a guess about silence).
 * A later sweep would have to rediscover both, and it would have to re-open a film a person had already
 * approved - which is what the owner said not to do: the new films get clips, the old ones are left alone.
 *
 * What this writes is not a finished clip. It writes one render request per unit, carrying the parent's
 * approval snapshot and the window, so the worker's existing clip render path draws it, the existing
 * upload stores it, and the existing publisher holds it until the parent film is approved. The approval
 * gate then answers for each clip on its own: is the film still approved at this fingerprint, are these
 * the film's words for these ayahs, does the caption still carry the pointer and the credits.
 */
import { planAyahPages, planClipAyahPages, parseVideoClipSpec, type QuranFilmAyah } from "./quran-ayah-pages";
import { planFilmClipCuts, type ClipCutPlan, type ClipCutWindow } from "./clip-cut-plan";

export type FilmClipRequestRow = {
  /** Unique per film and window, so a second run of the same step writes nothing. */
  automationKey: string;
  category: string;
  audience: string;
  title: string;
  /** The clip's length in seconds, rounded to the hundredth the column stores. */
  durationSeconds: number;
  content: Record<string, unknown>;
};

export type FilmClipHookResult = {
  rows: FilmClipRequestRow[];
  refusals: Array<{ unitIndex: number | null; reason: string; detail: string }>;
  plan: ClipCutPlan | null;
};

export type FilmClipHookInput = {
  parentRequestId: string;
  /** The film's public address. Every clip's description carries it, and the gate refuses a clip without it. */
  parentUrl: string;
  parentTitle: string;
  parentApprovalSnapshotHash: string;
  /** The film's own master file, which the clip's audio window is cut from. */
  parentVideoUrl: string;
  category: string;
  audience: string;
  /** The film's own ayahs, as the request carried them. Empty for a film that is not a quran film. */
  ayahs: readonly QuranFilmAyah[];
  durationSeconds: number;
  cardChangesSeconds: readonly number[];
  envelope: readonly number[];
  /** The composition the film was rendered with, for the clip's own page plan. */
  composition: { lineChars: number; linesPerPage: number };
  /** The parent's caption, which already carries the credits the publish gate checks. */
  parentCaption: string;
  minClipSeconds?: number;
  maxClipSeconds?: number;
  windowSeconds?: number;
};

/** The pointer line every clip's description carries, in the words the channel already uses. */
export function clipPointerLine(parentUrl: string): string {
  return "الفيديو الكامل: " + parentUrl;
}

/** The clip's description: the film's own caption, which holds the credits, and the pointer to the film. */
export function buildClipCaption(parentCaption: string, parentUrl: string): string {
  const base = parentCaption.trim();
  const pointer = clipPointerLine(parentUrl);
  if (base.includes(parentUrl)) return base;
  return base ? base + "\n\n" + pointer : pointer;
}

/**
 * The clips a film cuts into, as request rows.
 *
 * A film with one unit has no clips: the clip would be the film, published twice on the same channel. That
 * is refused rather than emitted, and it is the ordinary case for a ten-second adhkar film, which is why
 * the refusal is named and counted rather than treated as an error.
 */
export function planFilmClipRequests(input: FilmClipHookInput): FilmClipHookResult {
  const refusals: FilmClipHookResult["refusals"] = [];
  if (!input.ayahs.length) {
    return {
      rows: [],
      refusals: [
        {
          unitIndex: null,
          reason: "no_units",
          detail:
            "This film carries no ayahs, so its units are not in its own data and a cut would be a guess. " +
            "The hook cuts quran films from their page plan; another category needs its own unit source before it can be cut.",
        },
      ],
      plan: null,
    };
  }

  // The unit is the card, not the verse: a page holds whole ayahs, so a page can carry one verse or a few
  // short ones, and a long verse can run to three pages. The film's own page plan already decided that, and
  // a cut can only be made where the picture changes card - so the units are the runs of pages that open on
  // the same ayah. That is exactly the trial's shape: thirteen pages, eleven units, ayah 5 of al-Jumu'ah
  // being the three-page one.
  const pagePlan = planAyahPages(input.ayahs, input.composition);
  const units: Array<{ fromAyah: number; toAyah: number; cards: number }> = [];
  for (const page of pagePlan.pageAyahs) {
    const last = units[units.length - 1];
    if (last && last.fromAyah === page.ayahNumber) last.cards += 1;
    else units.push({ fromAyah: page.ayahNumber, toAyah: page.ayahNumber, cards: 1 });
  }
  for (let index = 0; index < units.length; index += 1) {
    const next = units[index + 1];
    units[index].toAyah = next ? next.fromAyah - 1 : Math.max(...input.ayahs.map((ayah) => ayah.ayahNumber));
  }
  const unitCardCounts = units.map((unit) => unit.cards);
  if (!units.length) {
    return {
      rows: [],
      refusals: [
        {
          unitIndex: null,
          reason: "unit_has_no_card",
          detail: "The film was drawn on no page, so it has no card to cut at.",
        },
      ],
      plan: null,
    };
  }

  const plan = planFilmClipCuts({
    durationSeconds: input.durationSeconds,
    cardChangesSeconds: input.cardChangesSeconds,
    envelope: input.envelope,
    unitCardCounts,
    minClipSeconds: input.minClipSeconds,
    maxClipSeconds: input.maxClipSeconds,
    windowSeconds: input.windowSeconds,
  });
  refusals.push(...plan.refusals);

  if (plan.clips.length === 1 && units.length === 1) {
    return {
      rows: [],
      refusals: [
        ...refusals,
        {
          unitIndex: 0,
          reason: "single_unit_film",
          detail:
            "The film is one unit " + plan.clips[0].durationSeconds + " s long. Its only clip would be the film itself, " +
            "so publishing it as a Short would put the same video on the channel twice.",
        },
      ],
      plan,
    };
  }

  const caption = buildClipCaption(input.parentCaption, input.parentUrl);
  const rows = plan.clips.map((clip) =>
    buildClipRow({ input, clip, unit: units[clip.unitIndex], composition: input.composition, caption }),
  );
  return { rows, refusals, plan };
}

function buildClipRow(args: {
  input: FilmClipHookInput;
  clip: ClipCutWindow;
  unit: { fromAyah: number; toAyah: number };
  composition: { lineChars: number; linesPerPage: number };
  caption: string;
}): FilmClipRequestRow {
  const { input, clip, unit, composition, caption } = args;
  const ayahs = input.ayahs;
  const fromAyah = unit.fromAyah;
  const toAyah = unit.toAyah;
  // The clip's own words, planned at the film's own wrap: this is the text the inherited approval is
  // compared against, token for token, and the text the clip's card draws.
  const clipPlan = planClipAyahPages(ayahs, { fromAyah, toAyah }, composition);
  const label = fromAyah === toAyah ? String(fromAyah) : fromAyah + "-" + toAyah;
  return {
    automationKey: "clip:" + input.parentRequestId + ":" + fromAyah + "-" + toAyah,
    category: input.category,
    audience: input.audience,
    title: input.parentTitle + " — الآية " + label,
    durationSeconds: clip.durationSeconds,
    content: {
      audience: input.audience,
      quranAyahs: ayahs.filter((ayah) => ayah.ayahNumber >= fromAyah && ayah.ayahNumber <= toAyah),
      clip: {
        parentRequestId: input.parentRequestId,
        // The film's own master: the clip's audio window is cut from it, so the clip plays the film's own
        // recitation at the film's own timeline rather than a rebuild of it.
        masterUrl: input.parentVideoUrl,
        parentApprovalSnapshotHash: input.parentApprovalSnapshotHash,
        parentUrl: input.parentUrl,
        fromAyah,
        toAyah,
        text: clipPlan.text,
        caption,
        inSeconds: clip.startSeconds,
        outSeconds: clip.endSeconds,
        cardChangeSeconds: clip.cardChangeSeconds,
        cutDriftSeconds: clip.driftSeconds,
      },
    },
  };
}

/** Reads the clip block off a request row, so a re-run can tell what already exists. */
export function existingClipWindow(content: unknown): { fromAyah: number; toAyah: number } | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const clip = (content as Record<string, unknown>).clip;
  if (!clip || typeof clip !== "object" || Array.isArray(clip)) return null;
  return parseVideoClipSpec(clip);
}
