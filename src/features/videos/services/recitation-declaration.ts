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
 *   - A film of a category that claims scripture is left alone - with one exception, added on
 *     2026-12-23, and the reason the label stopped being decisive.
 *
 * THE EXCEPTION: A HADITH FILM MAY DECLARE NO RECITATION, AND MUST SAY WHAT ITS AUDIO IS INSTEAD.
 *
 * A hadith film's audio is Arabic TTS narration of the hadith text. It is not a recording of a
 * reciter, and the recitation register - which governs recorded recitation and the licences behind
 * it - has nothing to say about it. The old rule refused the declaration because the row is
 * scripture-typed, which is a guard rejecting a correct statement on the basis of a label rather
 * than a property.
 *
 * So the declaration is allowed, and it is no longer a bare boolean: it carries the audio kind it
 * was written for, and this module refuses a scripture-typed row whose audio kind it cannot state.
 * The rule is "you may say there is no recitation, but only while saying what there is instead", so
 * the false can never be reached by accident or by omission.
 *
 * THE RULE, in the terms it should be read in: a declaration may say there is no recitation only
 * when the audio it names instead is the kind of audio that row is supposed to have. TTS narration on
 * a hadith is. TTS narration on a Quran verse is not - a Quran film's audio is supposed to be a
 * recitation, so "no recitation, TTS instead" is not an honest statement about a different kind of
 * audio, it is the hole the register exists to close. The label was not the property for hadith; it
 * is the property for Quran.
 *
 * THE EXCEPTION STOPS AT HADITH, AND QURAN IS STILL REFUSED. Concretely, because judgeRecitationSource
 * in recitation-approval.ts treats any complete declaration as the answer
 * (`if (declarationVerdict.states) return { ok: true }`), a Quran row that declares
 * hasRecitation: false would publish without its audio ever being tied to a source or a chapter. The
 * factory's Quran rows declare the bundled CC0 source and its chapters, so nothing in the pipeline
 * needs the exception there.
 *
 * The residual case is named rather than hidden: a `type: "other"` film whose narration reads an
 * ayah aloud is not a scripture row by category, so it declares no recitation and passes this gate.
 * That defect - a verse spoken by TTS, held on 2026-12-20 at 09:15Z - is caught by the render hold,
 * not by this gate, and this module does not pretend otherwise.
 */

export type TtsRecitationDeclaration = {
  hasRecitation: false;
  /** What the audio is instead, so the false is a statement about something rather than a blank. */
  audioKind: "arabic_tts_narration";
  recitationDeclarationAt: string;
  recitationDeclarationNote: string;
};

export const TTS_NO_RECITATION_NOTE =
  "written at render: content.audio.kind is arabic_tts_narration and the verse gate measured the card against its claim, so the film carries no recitation";

export function ttsRecitationDeclaration(input: {
  audioKind?: unknown;
  /**
   * Every audio URL the row records. A row that carries recorded recitation is not a row that can
   * say it has none, whatever its type or its audio kind says, so these are read rather than
   * assumed absent. Without them this function would be asserting the audio kind instead of
   * observing it: the caller passes audio.kind from the render, and a hadith row that also carries
   * recitationAudioUrls would have declared "no recitation" over a real recording.
   */
  audioUrl?: unknown;
  humanAudioUrl?: unknown;
  recitationAudioUrls?: unknown;
  hasRecitation?: unknown;
  recitationSourceId?: unknown;
  recitationChapters?: unknown;
  type?: unknown;
  verseCheckState?: unknown;
  now?: Date;
}): TtsRecitationDeclaration | null {
  if (input.audioKind !== "arabic_tts_narration") return null;
  // Derived from the audio, not asserted: any recorded audio on the row means it cannot declare that
  // it carries no recitation.
  const carriesRecordedAudio =
    [input.audioUrl, input.humanAudioUrl].some((url) => typeof url === "string" && url.trim() !== "") ||
    (Array.isArray(input.recitationAudioUrls) && input.recitationAudioUrls.length > 0);
  if (carriesRecordedAudio) return null;
  if (input.hasRecitation != null) return null;
  if (input.recitationSourceId != null) return null;
  if (input.recitationChapters != null) return null;
  const type = typeof input.type === "string" ? input.type.trim() : "";
  // Quran stays refused: judgeRecitationSource accepts a complete declaration as the answer, so a
  // Quran row declaring no recitation would publish with its audio tied to no source at all. See the
  // header. Hadith is narration of a text, not a recording, and declares with its audio kind.
  if (type === "quran") return null;
  if (input.verseCheckState !== "match") return null;
  return {
    hasRecitation: false,
    audioKind: "arabic_tts_narration",
    recitationDeclarationAt: (input.now ?? new Date()).toISOString(),
    recitationDeclarationNote: TTS_NO_RECITATION_NOTE,
  };
}
