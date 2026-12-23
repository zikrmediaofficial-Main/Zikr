/**
 * The declaration a TTS-narrated film owes the publish gate.
 *
 * `judgeRecitationSource` in recitation-approval.ts refuses a film that names no recitation source
 * and does not say it carries none. That is the right refusal for a film whose audio is a mystery.
 * It is the wrong answer for the commonest film the renderer makes: Arabic TTS narration, generated
 * in-process, with no URL for anything to derive a source from. Three of those films were refused
 * at publish on 2026-12-20 (run 2381, 08:15:24Z) and their declaration had to be reconstructed from
 * the queue afterwards.
 *
 * Writing it at render closes that class: the film declares itself when it exists.
 *
 * Two conditions keep the declaration honest, and both matter more than the convenience.
 *   - A film that already declares anything is left alone. A Quran row with a recitationSourceId is
 *     not this module's to overwrite.
 *   - A film of a category that claims scripture is left alone. `hasRecitation: false` on a Quran or
 *     hadith film would answer the gate's question falsely, and the gate would then pass a film
 *     whose card carries an ayah.
 *
 * The residual case is named rather than hidden: a `type: "other"` film whose narration reads an
 * ayah aloud is not a scripture row by category, so it declares no recitation and passes this gate.
 * That defect - a verse spoken by TTS, held on 2026-12-20 at 09:15Z - is caught by the render hold,
 * not by this gate, and this module does not pretend otherwise.
 */

export type TtsRecitationDeclaration = {
  hasRecitation: false;
  recitationDeclarationAt: string;
  recitationDeclarationNote: string;
};

export const TTS_NO_RECITATION_NOTE =
  "written at render: content.audio.kind is arabic_tts_narration and the verse gate measured the card against its claim, so the film carries no recitation";

export function ttsRecitationDeclaration(input: {
  audioKind?: unknown;
  hasRecitation?: unknown;
  recitationSourceId?: unknown;
  recitationChapters?: unknown;
  type?: unknown;
  verseCheckState?: unknown;
  now?: Date;
}): TtsRecitationDeclaration | null {
  if (input.audioKind !== "arabic_tts_narration") return null;
  if (input.hasRecitation != null) return null;
  if (input.recitationSourceId != null) return null;
  if (input.recitationChapters != null) return null;
  const type = typeof input.type === "string" ? input.type.trim() : "";
  if (type === "quran" || type === "hadith") return null;
  if (input.verseCheckState !== "match") return null;
  return {
    hasRecitation: false,
    recitationDeclarationAt: (input.now ?? new Date()).toISOString(),
    recitationDeclarationNote: TTS_NO_RECITATION_NOTE,
  };
}
