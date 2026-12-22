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
  /** The style family this plate belongs to. A film draws every plate from one family. */
  family?: string;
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
  /** The style family of the plates in it; absent on sequences written before families existed. */
  family?: string;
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

/** The family a sequence belongs to: its own field, or the family of its first plate. */
export function familyOfSequence(store: BackgroundStore, sequence: BackgroundSequence): string | null {
  if (sequence.family) return sequence.family;
  const first = store.plates.find((plate) => plate.id === sequence.plateIds[0]);
  return first?.family ?? null;
}

export type FamilyChoice = {
  sequence: BackgroundSequence | null;
  family: string | null;
  /** Every family that could have served this film, and why it did not. Recorded, not discarded. */
  considered: Array<{ family: string; reason: string }>;
};

/**
 * The sequence a film gets, chosen family first.
 *
 * The owner's requirement, in his words: every video takes every type - and the style must vary between
 * films rather than inside one, so a film draws all its plates from a single family. A family is eligible
 * only when it holds at least as many plates as this film needs, which is computed per film: a four-plate
 * film can draw from a five-plate family and a seven-plate film cannot. Any fixed floor is wrong for one
 * of those two cases.
 *
 * The family the previous film used is excluded while another eligible family remains, because two films
 * in a row in one style is the complaint this exists to answer. Eligibility is the gate; depth is the
 * quality - a family sitting exactly at the floor will repeat its plates sooner than a deep one, and the
 * choice records both so that is visible rather than surprising.
 */
export function pickFilmSequence(
  store: BackgroundStore,
  topic: string,
  seed: string,
  options: { previousFamily?: string | null; platesNeeded?: number; preferredFamily?: string | null } = {},
): FamilyChoice {
  const needed = Math.max(2, options.platesNeeded ?? 2);
  const considered: Array<{ family: string; reason: string }> = [];
  const usable = usableSequencesForTopic(store, topic);
  const byFamily = new Map<string, BackgroundSequence[]>();
  for (const sequence of usable) {
    const family = familyOfSequence(store, sequence);
    if (!family) {
      considered.push({ family: sequence.id, reason: "sequence names no family and its first plate names none either" });
      continue;
    }
    const list = byFamily.get(family) ?? [];
    list.push(sequence);
    byFamily.set(family, list);
  }

  const eligible: string[] = [];
  for (const [family, sequences] of [...byFamily.entries()].sort()) {
    const distinct = new Set(sequences.flatMap((sequence) => sequence.plateIds));
    if (distinct.size < needed) {
      considered.push({ family, reason: `too shallow: ${distinct.size} plates for a film that needs ${needed}` });
      continue;
    }
    eligible.push(family);
    considered.push({ family, reason: `eligible: ${distinct.size} plates for a film that needs ${needed}` });
  }

  // A type can name the family its films are drawn from. It wins when it is eligible for this topic,
  // and it loses loudly when it is not: a type set to a family with no usable sequence for its topic
  // falls back to the rotation it had before, and the reason is recorded rather than the setting being
  // silently ignored. A family named but never applied is the kind of control that looks wired and is not.
  const preferred = options.preferredFamily?.trim() || null;
  if (preferred) {
    if (eligible.includes(preferred)) {
      considered.push({ family: preferred, reason: "chosen: this type's own background family" });
      const sequences = byFamily.get(preferred) ?? [];
      let preferredHash = 0;
      for (const char of seed) preferredHash = (preferredHash * 31 + char.charCodeAt(0)) % 1_000_003;
      const chosen = sequences[preferredHash % sequences.length] ?? null;
      return { sequence: chosen, family: preferred, considered };
    }
    considered.push({
      family: preferred,
      reason: eligible.includes(preferred)
        ? "this type's family"
        : "set on the type but not eligible for this topic, so the rotation decided instead",
    });
  }

  let pool = eligible;
  if (options.previousFamily && eligible.length > 1) {
    pool = eligible.filter((family) => family !== options.previousFamily);
    considered.push({ family: options.previousFamily, reason: "excluded: the previous film used it" });
  }

  if (eligible.length === 1) {
    considered.push({
      family: eligible[0],
      reason: "the only eligible family for this topic: the rotation has nothing to alternate with",
    });
  }
  if (pool.length === 0) return { sequence: null, family: null, considered };

  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
  const family = pool[hash % pool.length];
  const sequences = byFamily.get(family) ?? [];
  const sequence = sequences[hash % sequences.length] ?? null;
  return { sequence, family, considered };
}
