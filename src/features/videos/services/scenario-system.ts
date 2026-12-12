/**
 * The scenario system: the machine that produces episodes, not another series.
 *
 * A verse, a hadith, a dhikr item, an article and a life story are not the same episode shape. Each
 * branch has a template that says what the episode is made of: an opening, a body, a turn and a
 * close, how many scenes each beat holds, and what the text does in each. The generator takes one
 * piece of content and produces a scenario from its branch's template, with the scenes chosen from
 * the asset library by what the content says rather than by which section it came from.
 *
 * Two branches are built first and completely: the verse branch, because it is the largest and the
 * most constrained, and the life-stories branch, because it is the freest and shows whether the
 * templates actually differ. If both of those produce the same episode shape, the templates are
 * decoration.
 *
 * Life stories carry no scripture to lean on, so they carry their own source discipline: a story
 * that is sourced names its source, a lesson in the founder's own words says so, and nothing in
 * between is allowed to look like a hadith. The generator refuses rather than guesses.
 */

import type { SceneKind } from "./scene-graph";
import type { SceneMood, SceneTopic } from "./scene-library-record";

export const SCENARIO_BRANCHES = ["verse", "hadith", "dua", "dhikr", "article", "life-story", "kids-story"] as const;
export type ScenarioBranch = (typeof SCENARIO_BRANCHES)[number];

/** What the text does in a beat. A caption is not a recited panel, and neither is a card. */
export const BEAT_TEXT_TREATMENTS = ["recited", "caption", "card"] as const;
export type BeatTextTreatment = (typeof BEAT_TEXT_TREATMENTS)[number];

export type ScenarioBeat = {
  role: "opening" | "body" | "turn" | "close";
  scenes: number;
  text: BeatTextTreatment;
  /** Hold range for one scene in this beat, in seconds. */
  hold: { min: number; max: number };
  /** What this beat is for, in one line, so a reviewer can tell a wrong scenario from a dull one. */
  purpose: string;
};

export type BranchTemplate = {
  branch: ScenarioBranch;
  beats: ScenarioBeat[];
  /** Whether the branch's text is fixed source material or the founder's own writing. */
  textSource: "scripture" | "authored";
};

const NARRATIVE_HOLD = { min: 8, max: 16 } as const;
const RECITED_HOLD = { min: 12, max: 22 } as const;

/**
 * The verse branch: the text is the subject. An opening card sets the place, the panel carries the
 * ayahs in two or three beats, a short turn names the surah, and a close holds the same scene the
 * opening used so the video ends where it began.
 */
const VERSE_TEMPLATE: BranchTemplate = {
  branch: "verse",
  textSource: "scripture",
  beats: [
    { role: "opening", scenes: 1, text: "card", hold: RECITED_HOLD, purpose: "place the video: plate, register, no text" },
    { role: "body", scenes: 2, text: "recited", hold: RECITED_HOLD, purpose: "carry the ayahs, one span per scene, never split mid-ayah" },
    { role: "turn", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "name the surah and the ayah range" },
    { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "hold the opening scene again so the video lands" },
  ],
};

/**
 * The life-story branch: no scripture, so the writing carries it. More scenes, shorter holds, and
 * every beat is a caption over a scene that shows the situation rather than the words.
 */
const LIFE_STORY_TEMPLATE: BranchTemplate = {
  branch: "life-story",
  textSource: "authored",
  beats: [
    { role: "opening", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "the situation, in one sentence, over the place it happens" },
    { role: "body", scenes: 4, text: "caption", hold: NARRATIVE_HOLD, purpose: "the story in beats, one event per scene" },
    { role: "turn", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "the lesson, in his own words, labelled as such" },
    { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field, nothing else on it" },
  ],
};

export const BRANCH_TEMPLATES: Record<ScenarioBranch, BranchTemplate> = {
  verse: VERSE_TEMPLATE,
  "life-story": LIFE_STORY_TEMPLATE,
  hadith: {
    branch: "hadith",
    textSource: "scripture",
    beats: [
      { role: "opening", scenes: 1, text: "card", hold: RECITED_HOLD, purpose: "place the video before any text appears" },
      { role: "body", scenes: 2, text: "recited", hold: RECITED_HOLD, purpose: "the hadith text, then its explanation" },
      { role: "turn", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "the book and the narrator, named" },
      { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field" },
    ],
  },
  dua: {
    branch: "dua",
    textSource: "scripture",
    beats: [
      { role: "opening", scenes: 1, text: "card", hold: RECITED_HOLD, purpose: "place the video before any text appears" },
      { role: "body", scenes: 1, text: "recited", hold: RECITED_HOLD, purpose: "the dua itself, whole, never split" },
      { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field" },
    ],
  },
  dhikr: {
    branch: "dhikr",
    textSource: "scripture",
    beats: [
      { role: "body", scenes: 1, text: "recited", hold: RECITED_HOLD, purpose: "one dhikr item is the whole video" },
      { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field" },
    ],
  },
  article: {
    branch: "article",
    textSource: "authored",
    beats: [
      { role: "opening", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "the question the article answers" },
      { role: "body", scenes: 3, text: "caption", hold: NARRATIVE_HOLD, purpose: "the argument in three beats" },
      { role: "turn", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "what to do about it" },
      { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field" },
    ],
  },
  "kids-story": {
    branch: "kids-story",
    textSource: "scripture",
    beats: [
      { role: "opening", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the world, in the kids palette" },
      { role: "body", scenes: 4, text: "caption", hold: NARRATIVE_HOLD, purpose: "the story, one event per scene, nobody holy depicted" },
      { role: "turn", scenes: 1, text: "caption", hold: NARRATIVE_HOLD, purpose: "the lesson for a child" },
      { role: "close", scenes: 1, text: "card", hold: NARRATIVE_HOLD, purpose: "the end card: the lockup on the night field" },
    ],
  },
};

/** One piece of content the generator can build a scenario from. */
export type ScenarioContent = {
  id: string;
  branch: ScenarioBranch;
  register: SceneTopic;
  mood: SceneMood;
  subject: string;
  /** The source reference for scripture, or the author's own marker for authored branches. */
  sourceRef: string | null;
  /** For an authored branch: whether the piece claims to be sourced or is the founder's own words. */
  authorship?: "sourced" | "his-own-words";
};

export type ScenarioScene = {
  role: ScenarioBeat["role"];
  text: BeatTextTreatment;
  holdSeconds: number;
  /** What the scene has to be able to serve, so the library can be searched for it. */
  needs: { register: SceneTopic; mood: SceneMood; textArea: "centre" | "lower" | "none" };
  purpose: string;
};

export type ScenarioWarning = {
  code: "repetition-risk";
  detail: string;
};

export type Scenario = {
  contentId: string;
  branch: ScenarioBranch;
  scenes: ScenarioScene[];
  totalSeconds: number;
  /** The line a reviewer checks: where the text came from. */
  textProvenance: string;
  /** Said at generation time, not discovered on the seventh video that looks like the first. */
  warnings: ScenarioWarning[];
  /** Present only when a track timed the film; absent means the template's holds stand. */
  audioTiming?: AudioTiming;
};

export type ScenarioRefusal = { refused: true; reason: string };

/**
 * Generates the scenario. The hold for each scene is the middle of its beat's range, and the
 * total is whatever the beats add up to: a scenario's length is a consequence of its shape, never a
 * target it is stretched to meet.
 */
export function generateScenario(
  content: ScenarioContent,
  /** How many distinct scenes the library can actually offer this register and mood. */
  library?: { distinctScenesForRegister: number },
): Scenario | ScenarioRefusal {
  const template = BRANCH_TEMPLATES[content.branch];
  if (!template) return { refused: true, reason: `no template for branch ${content.branch}` };

  // Source discipline. A branch built on scripture must name its reference; a life story must say
  // whether it is sourced or his own words, and it may not borrow scripture's authority.
  if (template.textSource === "scripture" && !content.sourceRef) {
    return { refused: true, reason: `${content.branch} needs a source reference; it may not be written from memory` };
  }
  if (template.textSource === "authored" && !content.authorship) {
    return { refused: true, reason: `${content.branch} must declare whether it is sourced or his own words` };
  }
  if (template.textSource === "authored" && content.authorship === "sourced" && !content.sourceRef) {
    return { refused: true, reason: "a story that claims to be sourced must name its source" };
  }

  const scenes: ScenarioScene[] = [];
  for (const beat of template.beats) {
    const holdSeconds = Math.round((beat.hold.min + beat.hold.max) / 2);
    for (let index = 0; index < beat.scenes; index += 1) {
      scenes.push({
        role: beat.role,
        text: beat.text,
        holdSeconds,
        needs: {
          register: content.register,
          mood: content.mood,
          textArea: beat.text === "recited" ? "centre" : beat.text === "caption" ? "lower" : "none",
        },
        purpose: beat.purpose,
      });
    }
  }
  const textProvenance =
    template.textSource === "scripture"
      ? `scripture: ${content.sourceRef}`
      : content.authorship === "sourced"
        ? `sourced: ${content.sourceRef}`
        : "his own words, labelled as such on screen";
  const warnings: ScenarioWarning[] = [];
  const available = library?.distinctScenesForRegister;
  if (typeof available === "number" && available < scenes.length) {
    warnings.push({
      code: "repetition-risk",
      detail:
        `${content.branch} needs ${scenes.length} distinct scenes for its template and the library holds ${available} ` +
        `for this register, so this scenario repeats ${scenes.length - available}. It will look like the video before it.`,
    });
  }
  return {
    contentId: content.id,
    branch: content.branch,
    scenes,
    totalSeconds: scenes.reduce((total, scene) => total + scene.holdSeconds, 0),
    textProvenance,
    warnings,
  };
}

/** Per-branch coverage, so "a scenario for every piece of content" is a number and not an ambition. */
export const BRANCH_THIN_THRESHOLD = 25;

export function branchCoverage(counts: Record<string, number>): Array<{ branch: ScenarioBranch; content: number; thin: boolean; note: string }> {
  return SCENARIO_BRANCHES.map((branch) => {
    const content = counts[branch] ?? 0;
    const thin = content < BRANCH_THIN_THRESHOLD;
    return {
      branch,
      content,
      thin,
      note: content === 0
        ? "no content in this branch: it cannot generate anything"
        : thin
          ? `thin: ${content} pieces, so scenarios from it will repeat the same scenes`
          : `${content} pieces`,
    };
  });
}

/** The scene kind a branch renders as, so a scenario can be published and linked like any scene. */
export function sceneKindForBranch(branch: ScenarioBranch): SceneKind {
  switch (branch) {
    case "verse": return "verse";
    case "hadith": return "hadith";
    case "dua": return "dua";
    case "dhikr": return "dhikr";
    case "kids-story": return "kids-story";
    case "life-story": return "story";
    default: return "narration";
  }
}

/**
 * Audio is what times a film when it exists.
 *
 * A template's holds are a plan, not a decision: once a recitation or a narration track lands, the
 * scenes it covers are timed by it and the total is the audio's length plus the beats that carry no
 * audio at all (the opening and closing cards). Without a track the template's holds stand, so a
 * scenario is always renderable and always honest about which of the two timed it.
 */
export type ScenarioAudio = {
  kind: "recitation" | "narration";
  durationSeconds: number;
  /** Where the track lives. Null when the slot is filled by silence to prove the timing. */
  assetRef: string | null;
};

export type AudioTiming = {
  kind: ScenarioAudio["kind"];
  durationSeconds: number;
  /** How the audio was spread across the scenes it covers. */
  spread: "evenly-by-planned-hold";
  /** The scenes the audio timed. */
  timedSceneCount: number;
};

export function applyAudioTiming(scenario: Scenario, audio: ScenarioAudio | null): Scenario {
  if (!audio || !Number.isFinite(audio.durationSeconds) || audio.durationSeconds <= 0) return scenario;
  // A recitation times the recited panels; a narration times the captions. Neither touches a card.
  const treatment = audio.kind === "recitation" ? "recited" : "caption";
  const timed = scenario.scenes.filter((scene) => scene.text === treatment);
  if (timed.length === 0) return scenario;
  const planned = timed.reduce((total, scene) => total + scene.holdSeconds, 0);
  let assigned = 0;
  const scenes = scenario.scenes.map((scene) => {
    if (scene.text !== treatment) return scene;
    const index = timed.indexOf(scene);
    // The last timed scene takes the rounding remainder, so the scenes sum to the audio exactly.
    const holdSeconds =
      index === timed.length - 1
        ? Math.round(audio.durationSeconds) - assigned
        : Math.round((audio.durationSeconds * scene.holdSeconds) / planned);
    assigned += holdSeconds;
    return { ...scene, holdSeconds: Math.max(1, holdSeconds) };
  });
  const timing: AudioTiming = {
    kind: audio.kind,
    durationSeconds: audio.durationSeconds,
    spread: "evenly-by-planned-hold",
    timedSceneCount: timed.length,
  };
  return {
    ...scenario,
    scenes,
    totalSeconds: scenes.reduce((total, scene) => total + scene.holdSeconds, 0),
    audioTiming: timing,
  };
}
