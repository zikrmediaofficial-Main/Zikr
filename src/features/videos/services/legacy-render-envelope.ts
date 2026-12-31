/**
 * The envelope a stored render is measured with when it predates the P08 gate.
 *
 * Two things were wrong when the revalidation pass first ran. It screened every stored film with
 * the third-party-footage screen and no caption band, so our own captions read as burned-in
 * lettering and every captioned film failed its own gate; and it applied a 135-second duration cap
 * written for template shorts to long-form episodes that run 231-247 seconds by design.
 *
 * Both corrections are deliberately narrow. The band may only describe the lower half of the
 * frame, so lettering in the upper half always fails; the duration limit may only be the long-form
 * constant, so nothing can ask for an arbitrary envelope.
 */
import type { ExcludedBand } from "./video-text-artifact-detection";
import { MEDIA_MAX_DURATION_SECONDS, MEDIA_MAX_LONG_FORM_SECONDS } from "./video-frame-diversity";

/** A recorded caption band may never reach above this line, or it stops being a caption band. */
const LOWEST_ALLOWED_BAND_TOP = 0.5;

function ratio(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return null;
  return parsed;
}

/**
 * The caption band a render recorded about itself, as fractions of the frame height.
 *
 * Absent, malformed, or reaching into the upper half of the frame means no band: the film is then
 * screened with the full provider screen, which is the strict reading and the safe failure.
 */
export function captionBandFromContent(content: unknown): ExcludedBand[] | undefined {
  if (!content || typeof content !== "object" || Array.isArray(content)) return undefined;
  const raw = (content as Record<string, unknown>).captionBand;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const top = ratio((raw as Record<string, unknown>).topRatio);
  const bottom = ratio((raw as Record<string, unknown>).bottomRatio);
  if (top === null || bottom === null) return undefined;
  if (!(top < bottom)) return undefined;
  if (top < LOWEST_ALLOWED_BAND_TOP) return undefined;
  return [{ topRatio: top, bottomRatio: bottom }];
}

/** Template versions whose renders are long-form films rather than template shorts. */
const LONG_FORM_TEMPLATE_PREFIXES = [
  "claymation-manual-",
  "prophet-story-longform-",
  // The template the studio actually renders episodes with. It was missing, so every episode it made was
  // measured against the shorts envelope: Lot 7 at 256s, Salih 5 at 285s, the handmade Badr film at 177s.
  // A list that names the templates its author had in mind is not a rule about the films that exist.
  "manual-episode-",
];

/**
 * The length class a stored render declares about itself.
 *
 * `longForm` is a declaration, and it has to be read as one: absent is not "short". It was read as
 * a boolean for months, so a row that said nothing was measured against the 135-second template
 * envelope - a 200-second episode failing a limit nobody had applied to it, and a 421-second film
 * failing for the right verdict with the wrong reason. Unknown is a third answer, and it is
 * measured against the STRICTER envelope: a row that does not say it is long-form does not get the
 * long-form allowance. Declaring the class is the row's job; guessing it was ours.
 */
export type RenderLengthClass = "short" | "long" | "unknown";

export function renderLengthClass(row: {
  template_version?: string | null;
  content?: Record<string, unknown> | null;
}): RenderLengthClass {
  const declared = row.content?.longForm;
  if (declared === true) return "long";
  if (declared === false) return "short";
  const version = typeof row.template_version === "string" ? row.template_version.trim().toLowerCase() : "";
  if (LONG_FORM_TEMPLATE_PREFIXES.some((prefix) => version.startsWith(prefix))) return "long";
  return "unknown";
}

/**
 * The duration envelope a stored render is measured with, and the class it came from. Unknown is
 * not skipped and not widened: it is measured, against the ordinary envelope, and the snapshot
 * records that the class was never declared so a reader can tell the two apart.
 */
export function envelopeForRender(row: {
  template_version?: string | null;
  content?: Record<string, unknown> | null;
}): { maxDurationSeconds: number; lengthClass: RenderLengthClass } {
  const lengthClass = renderLengthClass(row);
  return {
    maxDurationSeconds: lengthClass === "long" ? MEDIA_MAX_LONG_FORM_SECONDS : MEDIA_MAX_DURATION_SECONDS,
    lengthClass,
  };
}
