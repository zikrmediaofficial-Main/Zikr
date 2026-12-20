/**
 * The background store: which scenes a film may use, and which sequences of them.
 *
 * Two facts shape it, both measured rather than chosen. A scene is only usable if it moves - the same
 * drift scored 20% on a flat night sky and 85% on a textured street - so a scene carries its score and
 * the store refuses anything under the floor. And a scene sustains about five seconds before the zoom or
 * the pan has travelled as far as it can, so the unit a film actually asks for is a *sequence* of them
 * crossfading, not a single picture. A topic's coverage is therefore counted in sequences: "does quran
 * have three sequences" is the question the render asks, and it is the question this file answers.
 *
 * A scene is one of two kinds, and the kind is a fact about the file rather than a preference:
 *
 *   - `plate` is a still. The renderer supplies its motion (the drift), so its measured score is the
 *     share of frame pairs the drift moves on that picture.
 *   - `clip` is a video that moves by itself. The renderer uses it as it is, so its measured score is
 *     the share of frame pairs that move in the file.
 *
 * Both are first-class: the picker does not care which kind it got, and the recipe it writes records
 * which kind each scene was, because a film that used a clip and a film that used a still are not the
 * same film and the difference has to survive the render.
 *
 * Every scene records both places it lives - the repository path the site serves and the Cloudinary
 * public id - and the licence line its provenance supports, because a store is only reusable if the
 * next person can tell what they are allowed to do with each scene in it.
 */
export const BACKGROUND_MOTION_FLOOR = 0.5;

/**
 * How long one scene may hold the frame. A camera move over a still and a clip's own motion both run
 * out of travel, and a film whose picture stops changing reads as a frozen card - the defect the
 * motion QA refuses. Five seconds is the ceiling the store admits; the sequences sit under it.
 */
export const BACKGROUND_SCENE_SECONDS_MAX = 5;
export const BACKGROUND_SCENE_SECONDS_DEFAULT = 4.5;
export const BACKGROUND_CROSSFADE_SECONDS = 1;

export type BackgroundSceneKind = "plate" | "clip";

/** The two visual worlds the store holds. A film draws from one of them, never from both. */
export type BackgroundFamily = "clay" | "paper-cut" | "painted" | "kids" | "light";

/**
 * How to build a clip that is not committed as a file: the plate it starts from and the move that
 * animates it. A clip is reproducible from this, which is why a shelf of them can grow without growing
 * the repository - the recipe is the artefact, the mp4 is the output.
 */
export type BackgroundSceneSource = {
  /** The still the clip is rendered from, repo-relative. */
  plate: string;
  /** A move named in scripts/background-store/moves.json. */
  move: string;
  /** Exposure breath, 0 to about 0.03. */
  breath?: number;
  /** Grain strength, 0 to disable. */
  grain?: number;
};

export type BackgroundScene = {
  id: string;
  /** `plate` is a still the renderer drifts; `clip` is video that already moves. */
  kind: BackgroundSceneKind;
  /** The content topic this scene suits: quran, adhkar, dua, hadith, general, kids. */
  topic: string;
  /**
   * The light the scene is in: night, dusk, dawn, day. A film holds one time of day, so the sequence
   * rule needs this on the scene and not only on the catalogue row it came from.
   */
  timeOfDay?: string;
  /**
   * The visual family the scene belongs to: `clay` (the narrative world), `paper-cut` (layered cut
   * paper), `painted` (opaque gouache and tempera), `kids` (daylight, a place a child can name) or
   * `light` (abstract light
   * plates for the short contemplative pieces). Two families in one film is the failure; two in the
   * store is a range, so the family travels with the scene and the sequence rather than being implied.
   */
  family?: BackgroundFamily;
  /** Where the site serves it from. Empty for a clip that is built from its recipe instead. */
  path?: string;
  /** The Cloudinary public id, once it is uploaded. Null means repo-only for now. */
  cloudinary: string | null;
  /** The licence line the provenance supports, in words the owner can defend. */
  licence: string;
  /** Share of consecutive frame pairs that move, 0 to 1. */
  motionScore: number;
  /**
   * The file's real duration, in seconds - never rewritten, and never the scene's on-screen time. The
   * two are different numbers: a 6.0s file can serve a 5.0s scene, and the render trims at use time
   * rather than re-encoding the file, because the file's hash is what makes the store verifiable.
   */
  fileSeconds?: number;
  /** How to build the clip when it is not committed. Present on a clip with no path. */
  source?: BackgroundSceneSource;
  /**
   * What this scene was made from, when it was not made from a plate in the repo: a clip in the release
   * asset names the asset file, a committed clip names its own file. The plate rule counts distinct
   * identities, so a scene without one is not "its own plate" - it is a scene the rule cannot see, and
   * that is an error rather than a refusal.
   */
  plateIdentity?: string;
  /**
   * Where the file lives when it is neither committed nor reproducible: an asset in a GitHub release.
   * The render job fetches and extracts it before the build, and BGSTORE_RELEASE_DIR names the directory.
   */
  release?: { tag: string; assetId: number; file: string };
};

/** The name this type had when every scene was a still. Kept so older callers keep compiling. */
export type BackgroundPlate = BackgroundScene;

export type BackgroundSequence = {
  id: string;
  topic: string;
  /** The family every scene in this sequence belongs to. Missing means the first scene's family. */
  family?: BackgroundFamily;
  /** The scenes in order, crossfaded. Six or seven of them carry a film at five seconds each. */
  sceneIds: readonly string[];
  /** Optional per-scene on-screen seconds. Missing means BACKGROUND_SCENE_SECONDS_DEFAULT. */
  sceneSeconds?: readonly number[];
};

export type BackgroundStore = {
  version: number;
  scenes: readonly BackgroundScene[];
  sequences: readonly BackgroundSequence[];
  /** The name the picker's store used while every scene was a plate. Read by older stores. */
  plates?: readonly BackgroundScene[];
};

/** A scene is admitted when it moves, its licence is written down, and it can be drawn one way or another. */
export function plateIsUsable(scene: BackgroundScene): boolean {
  const hasFile = typeof scene.path === "string" && scene.path.trim().length > 0;
  const hasRecipe = Boolean(scene.source && scene.source.plate?.trim() && scene.source.move?.trim());
  // A scene may also live in a release asset the job extracts before the build.
  const hasRelease = Boolean(scene.release && scene.release.tag && scene.release.file);
  return (
    typeof scene.motionScore === "number" &&
    scene.motionScore >= BACKGROUND_MOTION_FLOOR &&
    typeof scene.licence === "string" &&
    scene.licence.trim().length > 0 &&
    (hasFile || hasRecipe || hasRelease)
  );
}

/** The same rule under the name that says what it does now that a scene may be a clip. */
export const sceneIsUsable = plateIsUsable;

/** The store's scenes, whichever field name the file was written with. */
export function storeScenes(store: BackgroundStore): readonly BackgroundScene[] {
  return store.scenes ?? store.plates ?? [];
}

/** A sequence's scene ids, whichever field name the file was written with. */
export function sequenceSceneIds(sequence: BackgroundSequence): readonly string[] {
  return sequence.sceneIds ?? (sequence as unknown as { plateIds?: readonly string[] }).plateIds ?? [];
}

export function sceneById(store: BackgroundStore, id: string): BackgroundScene | undefined {
  return storeScenes(store).find((candidate) => candidate.id === id);
}

/**
 * How long scene `index` of a sequence is declared to hold the frame. The declared value is returned as
 * it is - a clamp here would hide an over-long scene from `sequenceIsUsable` and let the ceiling be
 * broken by a typo. The renderer caps it at the ceiling itself, so a malformed store still cannot draw a
 * six-second scene.
 */
export function sceneSecondsFor(sequence: BackgroundSequence, index: number): number {
  const explicit = sequence.sceneSeconds?.[index];
  const seconds = typeof explicit === "number" && Number.isFinite(explicit) ? explicit : BACKGROUND_SCENE_SECONDS_DEFAULT;
  return Math.max(1, seconds);
}

/** What the renderer actually draws for scene `index`: the declared seconds, never over the ceiling. */
export function sceneRenderSecondsFor(sequence: BackgroundSequence, index: number): number {
  return Math.min(BACKGROUND_SCENE_SECONDS_MAX, sceneSecondsFor(sequence, index));
}

/** The length of the rendered sequence: the scenes minus the overlap of each crossfade. */
export function sequenceDurationSeconds(sequence: BackgroundSequence): number {
  const ids = sequenceSceneIds(sequence);
  if (ids.length === 0) return 0;
  const total = ids.reduce((sum, _id, index) => sum + sceneSecondsFor(sequence, index), 0);
  return Math.round((total - (ids.length - 1) * BACKGROUND_CROSSFADE_SECONDS) * 100) / 100;
}

/**
 * A film's picture has to come from at least this many distinct plates.
 *
 * Four, not three. With scenes near the five-second ceiling and one-second crossfades, three plates
 * spread evenly converge on about 43% of the runtime each and can never get under the third-of-runtime
 * ceiling beside this constant - a floor that every failing film passes is not a floor. Four converge
 * on about 32%, which is the first number that agrees with the ceiling.
 */
export const BACKGROUND_FILM_MIN_PLATES = 4;
/** No single plate may carry more than this share of a film's runtime. */
export const BACKGROUND_FILM_MAX_PLATE_SHARE = 1 / 3;

/**
 * Which plates a sequence draws on, and how much of the film each one carries.
 *
 * A scene names the plate it was made from, so a sequence of five scenes can still be one picture -
 * and that is the defect this measures. The per-scene ceiling says no scene holds the frame more than
 * five seconds; it says nothing about a film whose every scene came from the same still. The owner
 * watched a 19-second film and asked why it was one scene rather than several: the rule was per scene
 * and the experience is per film, so the rule now lives at the level he was looking at.
 */
export function sequencePlateSpread(
  store: BackgroundStore,
  sequence: BackgroundSequence,
): { plates: string[]; shareByPlate: Map<string, number>; totalSeconds: number; largestShare: number } {
  const ids = sequenceSceneIds(sequence);
  const totalSeconds = sequenceDurationSeconds(sequence);
  const shareByPlate = new Map<string, number>();
  for (const [index, id] of ids.entries()) {
    const scene = sceneById(store, id);
    const plate = scene?.source?.plate ?? scene?.plateIdentity;
    // A scene the rule cannot identify is not counted as a plate of its own: that would make every
    // unidentified clip look like a distinct picture and pass a rule it was never measured against.
    const key = plate ?? `unidentified:${id}`;
    shareByPlate.set(key, (shareByPlate.get(key) ?? 0) + sceneRenderSecondsFor(sequence, index));
  }
  const drawn = totalSeconds > 0 ? totalSeconds : 1;
  let largestShare = 0;
  for (const [plate, seconds] of shareByPlate) {
    // The crossfades mean the parts overlap the total; a share over 1 would be meaningless, so it is capped.
    const share = Math.min(1, seconds / drawn);
    shareByPlate.set(plate, Math.round(share * 1000) / 1000);
    if (share > largestShare) largestShare = share;
  }
  return { plates: [...shareByPlate.keys()], shareByPlate, totalSeconds, largestShare: Math.round(largestShare * 1000) / 1000 };
}

/** A film holds one time of day: this share of its runtime has to sit in the same light. */
export const BACKGROUND_FILM_MIN_TIME_SHARE = 0.6;

/**
 * How much of a film sits in its prevailing time of day.
 *
 * The same failure as mixing families, one level up: a night courtyard beside a sunset street is two
 * worlds in one film, and the first mechanical rebalance of this store made exactly that film. The
 * plate-spread rule could not see it, because every plate was distinct and every plate was in-family.
 */
export function sequenceTimeOfDaySpread(
  store: BackgroundStore,
  sequence: BackgroundSequence,
): { prevailing: string | null; share: number } {
  const ids = sequenceSceneIds(sequence);
  const byTime = new Map<string, number>();
  for (const [index, id] of ids.entries()) {
    const time = sceneById(store, id)?.timeOfDay ?? "unknown";
    byTime.set(time, (byTime.get(time) ?? 0) + sceneRenderSecondsFor(sequence, index));
  }
  let prevailing: string | null = null;
  let best = 0;
  let total = 0;
  for (const [time, seconds] of byTime) {
    total += seconds;
    if (seconds > best) {
      best = seconds;
      prevailing = time;
    }
  }
  return { prevailing, share: total > 0 ? Math.round((best / total) * 1000) / 1000 : 0 };
}

/** Why a sequence cannot make a film, in words a report can carry. Null means it can. */
export function sequenceFilmRefusal(store: BackgroundStore, sequence: BackgroundSequence): string | null {
  // First, the scenes the rule cannot see. A scene with no plate identity is an error, not a refusal:
  // "this clip was not measured" and "this clip was measured and rejected" are different states, and
  // folding them together is how a store fills with things nobody can account for.
  const unidentified = sequenceSceneIds(sequence).filter((id) => {
    const scene = sceneById(store, id);
    return !scene?.source?.plate && !scene?.plateIdentity;
  });
  if (unidentified.length > 0) {
    return `the rule cannot see ${unidentified.length} scene${unidentified.length === 1 ? "" : "s"} with no plate identity: ${unidentified.slice(0, 3).join(", ")}`;
  }
  const spread = sequencePlateSpread(store, sequence);
  if (spread.plates.length < BACKGROUND_FILM_MIN_PLATES) {
    return `${spread.plates.length} plate${spread.plates.length === 1 ? "" : "s"} for a film that needs ${BACKGROUND_FILM_MIN_PLATES}`;
  }
  const light = sequenceTimeOfDaySpread(store, sequence);
  if (light.prevailing && light.prevailing !== "unknown" && light.share < BACKGROUND_FILM_MIN_TIME_SHARE - 0.001) {
    return `its scenes split across times of day: only ${Math.round(light.share * 100)}% in ${light.prevailing}`;
  }
  if (spread.largestShare > BACKGROUND_FILM_MAX_PLATE_SHARE + 0.001) {
    return `one plate carries ${Math.round(spread.largestShare * 100)}% of the film, over the ${Math.round(
      BACKGROUND_FILM_MAX_PLATE_SHARE * 100,
    )}% ceiling`;
  }
  return null;
}

/**
 * A sequence is usable when every scene in it is, it has enough of them to cover a film, and no scene
 * holds the frame longer than the ceiling - which is the rule that keeps one plate from carrying a
 * film's picture while the rest of the store sits unused.
 */
export function sequenceIsUsable(store: BackgroundStore, sequence: BackgroundSequence): boolean {
  const ids = sequenceSceneIds(sequence);
  if (ids.length < 2) return false;
  const family = sequenceFamily(store, sequence);
  for (const [index, id] of ids.entries()) {
    const scene = sceneById(store, id);
    if (!scene || !sceneIsUsable(scene)) return false;
    if (sceneSecondsFor(sequence, index) > BACKGROUND_SCENE_SECONDS_MAX) return false;
    // One film, one world: a sequence that mixes families is refused rather than rendered.
    if (family && scene.family && scene.family !== family) return false;
  }
  // One film, several plates: the per-scene ceiling alone let a five-scene film be one picture.
  if (sequenceFilmRefusal(store, sequence)) return false;
  return true;
}

/**
 * The family a sequence draws from: its own, or the first scene's when it does not say. A film is made
 * in one world; two families in one film is the failure the family field exists to prevent, and two in
 * the store is a range.
 */
export function sequenceFamily(store: BackgroundStore, sequence: BackgroundSequence): BackgroundFamily | null {
  if (sequence.family) return sequence.family;
  const first = sequenceSceneIds(sequence)[0];
  return first ? (sceneById(store, first)?.family ?? null) : null;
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
