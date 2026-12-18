/**
 * The background store: which plates a film may use, and which sequences of them.
 *
 * Two facts shape it, both measured rather than chosen. A plate is only usable if the drift moves pixels
 * on it - the same drift scored 20% on a flat night sky and 85% on a textured street - so a plate carries
 * its score and the store refuses anything under the floor. And one plate sustains about eight to ten
 * seconds of drift before the zoom and the pan have travelled as far as they can, so the unit a film
 * actually asks for is a *sequence* of three or four plates crossfading, not a single plate. A topic's
 * coverage is therefore counted in sequences: "does adhkar have three sequences" is the question the
 * render asks, and it is the question this file answers.
 *
 * Every plate records both places it lives - the repository path the site serves and the Cloudinary
 * public id - and the licence line its provenance supports, because a store is only reusable if the next
 * person can tell what they are allowed to do with each plate in it.
 */
export const BACKGROUND_MOTION_FLOOR = 0.5;

export type BackgroundPlate = {
  id: string;
  /** The content topic this plate suits: quran, adhkar, dua, hadith, general, kids. */
  topic: string;
  /** Where the site serves it from. */
  path: string;
  /** The Cloudinary public id, once it is uploaded. Null means repo-only for now. */
  cloudinary: string | null;
  /** The licence line the provenance supports, in words the owner can defend. */
  licence: string;
  /** Share of consecutive frame pairs that move under the shipped drift, 0 to 1. */
  motionScore: number;
};

export type BackgroundSequence = {
  id: string;
  topic: string;
  /** Three or four plates, crossfaded, which is what carries a 30-second film. */
  plateIds: readonly string[];
};

export type BackgroundStore = {
  version: number;
  plates: readonly BackgroundPlate[];
  sequences: readonly BackgroundSequence[];
};

/** A plate is admitted when it moves under the drift and its licence is written down. */
export function plateIsUsable(plate: BackgroundPlate): boolean {
  return plate.motionScore >= BACKGROUND_MOTION_FLOOR && plate.licence.trim().length > 0 && plate.path.trim().length > 0;
}

/** A sequence is usable when every plate in it is, and it has enough of them to cover a film. */
export function sequenceIsUsable(store: BackgroundStore, sequence: BackgroundSequence): boolean {
  if (sequence.plateIds.length < 2) return false;
  return sequence.plateIds.every((id) => {
    const plate = store.plates.find((candidate) => candidate.id === id);
    return plate ? plateIsUsable(plate) : false;
  });
}

export function usableSequencesForTopic(store: BackgroundStore, topic: string): BackgroundSequence[] {
  return store.sequences.filter((sequence) => sequence.topic === topic && sequenceIsUsable(store, sequence));
}

/**
 * The sequence a film gets for its topic, chosen by a seed so the same film always gets the same one and
 * two films of a day do not get the same sequence. A topic with no usable sequence returns null, which
 * the render treats as "this topic cannot be filmed full-frame yet" rather than silently falling back to
 * a flat plate that would measure as still.
 */
export function pickSequence(store: BackgroundStore, topic: string, seed: string): BackgroundSequence | null {
  const usable = usableSequencesForTopic(store, topic);
  if (usable.length === 0) return null;
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
  return usable[hash % usable.length];
}

/** Coverage per topic, in sequences, which is the number that decides whether a topic can publish. */
export function topicCoverage(store: BackgroundStore): Array<{ topic: string; sequences: number }> {
  const topics = [...new Set(store.sequences.map((sequence) => sequence.topic))].sort();
  return topics.map((topic) => ({ topic, sequences: usableSequencesForTopic(store, topic).length }));
}
