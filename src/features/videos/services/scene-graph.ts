/**
 * Scenes as the unit of publishing, and compositions as paths through them.
 *
 * The publishable unit is the scene, about a minute, not the finished film. A scene publishes on
 * its own and is addressable on its own; longer videos are built afterwards by walking links
 * between scenes that share a subject, a register or something they say. The same scene can sit in
 * several compositions without being rendered again, which is the whole point: length comes out of
 * the content instead of a rule about how long a video should be.
 *
 * So the model is a graph, not a list:
 *
 * - a scene is the atom: its clip, its text reference, its register, its subject, its duration and
 *   its provenance;
 * - links are computed from what a scene says, using the closed vocabularies the rest of the
 *   pipeline already uses, so a scene about patience is findable from a verse about patience, a
 *   hadith about patience and a story about patience;
 * - a composition is an ordered path through those links, and it holds scene ids rather than
 *   copies, so nothing is re-rendered to appear in a second video.
 */

import type { SceneMood, SceneTopic } from "./scene-library-record";

/** The subjects the library can talk about. Closed, like every other vocabulary in the pipeline. */
export const SCENE_SUBJECTS = [
  "patience",
  "mercy",
  "gratitude",
  "repentance",
  "hope",
  "fear-of-allah",
  "trust-in-allah",
  "prayer",
  "charity",
  "family",
  "knowledge",
  "the-unseen",
] as const;
export type SceneSubject = (typeof SCENE_SUBJECTS)[number];

/** What a scene is made of, which decides its natural length more than any target does. */
export const SCENE_KINDS = ["verse", "hadith", "dua", "dhikr", "narration", "story", "kids-story", "card"] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];

export type Scene = {
  id: string;
  kind: SceneKind;
  register: SceneTopic;
  mood: SceneMood;
  subject: SceneSubject;
  /** The source text this scene carries, by reference. Never a copy of the text itself. */
  textRef: string | null;
  durationSeconds: number;
  /** Where the scene came from, so a composition can say what it is made of. */
  provenance: "system:pipeline" | "system:template-plate" | "system:element" | "operator";
  /** Null until the scene is published on its own. A composition may only use published scenes. */
  publishedAt: string | null;
  /** Which composition ids already contain it. A scene may belong to many. */
  compositionIds: string[];
};

export type SceneLink = {
  from: string;
  to: string;
  /** Why these two belong together, in the order the graph ranks them. */
  reason: "same-subject-same-register" | "same-subject" | "same-register-same-mood";
  weight: number;
};

const LINK_WEIGHTS: Record<SceneLink["reason"], number> = {
  "same-subject-same-register": 3,
  "same-subject": 2,
  "same-register-same-mood": 1,
};

/**
 * Links every published scene to the ones it belongs with. Deterministic: the same library always
 * produces the same graph, so a composition can be reproduced from its scene ids alone.
 */
export function linkScenes(scenes: Scene[]): SceneLink[] {
  const published = scenes.filter((scene) => scene.publishedAt !== null);
  const links: SceneLink[] = [];
  for (const from of published) {
    for (const to of published) {
      if (from.id === to.id) continue;
      let reason: SceneLink["reason"] | null = null;
      if (from.subject === to.subject && from.register === to.register) reason = "same-subject-same-register";
      else if (from.subject === to.subject) reason = "same-subject";
      else if (from.register === to.register && from.mood === to.mood) reason = "same-register-same-mood";
      if (!reason) continue;
      links.push({ from: from.id, to: to.id, reason, weight: LINK_WEIGHTS[reason] });
    }
  }
  return links.sort((a, b) => b.weight - a.weight || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/**
 * Every published scene that could be offered for a subject, ranked. This is the "found by what it
 * says rather than by which section it was made for" half of the model.
 */
export function scenesForSubject(scenes: Scene[], subject: SceneSubject): Scene[] {
  return scenes
    .filter((scene) => scene.publishedAt !== null && scene.subject === subject)
    .sort((a, b) => b.durationSeconds - a.durationSeconds);
}

/**
 * An ordered path through the graph. Greedy on the strongest link, never revisiting a scene, and it
 * stops when the links run out rather than padding to a target length: a forty-second dhikr scene
 * that is complete is a better video than a padded one that hits a number.
 */
export function assembleComposition(
  scenes: Scene[],
  input: { startSceneId: string; compositionId: string; maxScenes?: number; maxSeconds?: number },
): { compositionId: string; sceneIds: string[]; durationSeconds: number; stoppedBecause: string } {
  const byId = new Map(scenes.map((scene) => [scene.id, scene]));
  const start = byId.get(input.startSceneId);
  if (!start) return { compositionId: input.compositionId, sceneIds: [], durationSeconds: 0, stoppedBecause: "start scene not found" };
  if (start.publishedAt === null) {
    return { compositionId: input.compositionId, sceneIds: [], durationSeconds: 0, stoppedBecause: "start scene is not published" };
  }
  const links = linkScenes(scenes);
  const sceneIds = [start.id];
  let duration = start.durationSeconds;
  let stoppedBecause = "no further links";
  const maxScenes = input.maxScenes ?? Number.POSITIVE_INFINITY;
  const maxSeconds = input.maxSeconds ?? Number.POSITIVE_INFINITY;
  while (sceneIds.length < maxScenes) {
    const current = sceneIds[sceneIds.length - 1];
    const next = links.find((link) => link.from === current && !sceneIds.includes(link.to));
    if (!next) break;
    const candidate = byId.get(next.to);
    if (!candidate || candidate.publishedAt === null) continue;
    if (duration + candidate.durationSeconds > maxSeconds) {
      stoppedBecause = "would exceed the requested length";
      break;
    }
    sceneIds.push(candidate.id);
    duration += candidate.durationSeconds;
  }
  return { compositionId: input.compositionId, sceneIds, durationSeconds: duration, stoppedBecause };
}

/**
 * Whether a scene can stand alone and also sit inside a composition, which is the test of the
 * whole model: it is published once, it is addressable on its own, and a composition holds its id
 * rather than a copy, so nothing is rendered twice.
 */
export function sceneStandsAloneAndInComposition(
  scene: Scene,
  composition: { sceneIds: string[] },
): { standalone: boolean; inComposition: boolean; reRendered: false } {
  return {
    standalone: scene.publishedAt !== null,
    inComposition: composition.sceneIds.includes(scene.id),
    // A composition references the scene; it does not own a second render of it.
    reRendered: false,
  };
}
