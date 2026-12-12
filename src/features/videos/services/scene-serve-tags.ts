/**
 * What an asset can serve, rather than where it was born.
 *
 * A quiet desert dawn serves a verse about patience, a hadith about hope, a dua at daybreak and a
 * dhikr item equally well. Filing it under the section that caused it to be made would fence it
 * off from three of those four, and then the same picture gets generated again for the second
 * section. So an asset carries tags that describe what it can serve, and the section is a layer
 * that adds specificity instead of owning the asset.
 *
 * The vocabularies are closed on purpose. A free-text tag set decays into synonyms within a week
 * and then nothing matches anything; a closed set means a thin tag is visible as a thin tag.
 */

import type { SceneMood, SceneTopic } from "./scene-library-record";

/** Where the asset can plausibly sit: the place the frame shows, not the section it serves. */
export const SCENE_PLACES = [
  "desert",
  "dawn-sky",
  "night-sky",
  "mosque-interior",
  "mosque-exterior",
  "city",
  "mountain",
  "water",
  "garden",
  "home-interior",
  "road",
  "abstract-field",
] as const;
export type ScenePlace = (typeof SCENE_PLACES)[number];

export const SCENE_TIMES = ["fajr", "morning", "noon", "asr", "maghrib", "night", "any"] as const;
export type SceneTime = (typeof SCENE_TIMES)[number];

/** How much movement the frame carries, which decides whether it can sit under recitation. */
export const SCENE_MOTIONS = ["still", "slow-drift", "flowing", "moving"] as const;
export type SceneMotion = (typeof SCENE_MOTIONS)[number];

/** Where text can sit over the asset, in the composition's own vocabulary. */
export const SCENE_TEXT_AREAS = ["centre", "upper", "lower", "none"] as const;
export type SceneTextArea = (typeof SCENE_TEXT_AREAS)[number];

export type SceneServeTags = {
  /** The registers the asset can serve. One asset, several registers, by design. */
  registers: SceneTopic[];
  mood: SceneMood;
  place: ScenePlace;
  time: SceneTime;
  motion: SceneMotion;
  textArea: SceneTextArea;
  /** True only for material that is genuinely about one section and cannot serve another. */
  sectionSpecific: boolean;
};

/**
 * Which registers a mood serves when nothing else is known. This is the fallback that lets an
 * asset made for one section serve its neighbours instead of being locked to its origin.
 */
const MOOD_REGISTERS: Record<SceneMood, SceneTopic[]> = {
  calm: ["quran", "dua", "adhkar", "general"],
  reflective: ["hadith", "quran", "general"],
  hopeful: ["dua", "story", "general"],
  solemn: ["quran", "adhkar", "story"],
  warm: ["kids", "hadith", "dua"],
  dramatic: ["story", "quran"],
};

export function registersForMood(mood: SceneMood): SceneTopic[] {
  return MOOD_REGISTERS[mood];
}

/**
 * The tags an asset gets when only its origin is known: the mood decides which registers it can
 * serve, and the origin section is added to that list rather than replacing it.
 */
export function serveTagsForOrigin(input: {
  mood: SceneMood;
  originTopic: SceneTopic;
  place?: ScenePlace;
  time?: SceneTime;
  motion?: SceneMotion;
  textArea?: SceneTextArea;
}): SceneServeTags {
  const registers = new Set<SceneTopic>([input.originTopic, ...registersForMood(input.mood)]);
  return {
    registers: [...registers],
    mood: input.mood,
    place: input.place ?? "abstract-field",
    time: input.time ?? "any",
    motion: input.motion ?? "slow-drift",
    textArea: input.textArea ?? "centre",
    // Nothing is section-specific until it is shown to be: the default serves the whole library.
    sectionSpecific: false,
  };
}

/** Whether an asset may be offered for a request, and why not when it may not. */
export function servesRequest(
  tags: SceneServeTags,
  request: { topic: SceneTopic; mood: SceneMood; needsTextArea?: SceneTextArea },
): { serves: boolean; reason: string } {
  if (!tags.registers.includes(request.topic)) {
    return { serves: false, reason: "register not covered by this asset" };
  }
  if (request.needsTextArea && request.needsTextArea !== "none" && tags.textArea === "none") {
    return { serves: false, reason: "asset cannot carry text where the request needs it" };
  }
  return { serves: true, reason: tags.mood === request.mood ? "exact register match" : "same mood, offered not chosen" };
}
