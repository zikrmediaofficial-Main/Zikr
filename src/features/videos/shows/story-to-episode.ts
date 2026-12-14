import { HADY_SHOW, type HadySegmentId } from "./hady-show";

/**
 * Turns a published story into the skeleton of a Hady episode.
 *
 * The story text is carried over verbatim into the story segment: nothing here
 * writes narration, paraphrases scripture or invents a reference. The hook,
 * advice, reflection and closing are left empty on purpose, because a host
 * script has to be written and reviewed by a person before it can be rendered.
 * This module only does the mechanical part a person should not have to do by
 * hand: splitting the story into beats, checking it against the segment word
 * budget, and listing what is still missing.
 */

export type StoryEpisodeParts = Record<HadySegmentId, string>;

export type StoryEpisodeDraft = {
  title: string;
  sourceLabel: string;
  sourceUrl: string;
  parts: StoryEpisodeParts;
  beats: readonly string[];
  warnings: readonly string[];
};

export type StoryEpisodeInput = {
  title: string;
  text: string;
  sourceLabel: string;
  sourceUrl: string;
};

const SEGMENT_BUDGET = new Map(HADY_SHOW.segments.map((segment) => [segment.id, segment] as const));

export function countWords(value: string): number {
  const cleaned = value.replace(/\s+/gu, " ").trim();
  return cleaned ? cleaned.split(" ").filter(Boolean).length : 0;
}

/**
 * Splits story prose on blank lines. By default every paragraph is its own
 * beat, so the story keeps its shape; pass `maxBeats` to fold paragraphs
 * together for pacing, which still keeps every word in order.
 */
export function splitStoryBeats(text: string, maxBeats = Number.POSITIVE_INFINITY): string[] {
  const paragraphs = text
    .split(/\n\s*\n/gu)
    .map((paragraph) => paragraph.replace(/\s+/gu, " ").trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return [];

  const target = Math.max(1, Math.min(maxBeats, paragraphs.length));
  if (paragraphs.length <= target) return paragraphs;

  // Spread the paragraphs over the requested number of beats, keeping order and
  // never dropping text: the last beat takes whatever is left.
  const perBeat = Math.ceil(paragraphs.length / target);
  const beats: string[] = [];
  for (let index = 0; index < paragraphs.length; index += perBeat) {
    beats.push(paragraphs.slice(index, index + perBeat).join(" "));
  }
  return beats;
}

export function buildStoryEpisodeDraft(input: StoryEpisodeInput): StoryEpisodeDraft {
  const title = input.title.trim();
  const beats = splitStoryBeats(input.text);
  const storyText = beats.join("\n\n");
  const warnings: string[] = [];

  const storyBudget = SEGMENT_BUDGET.get("story");
  const storyWords = countWords(storyText);
  if (storyWords === 0) {
    warnings.push("The story has no text to carry into the episode.");
  } else if (storyBudget && storyWords > storyBudget.maxWords) {
    warnings.push(
      `The story is ${storyWords} words; the story segment allows at most ${storyBudget.maxWords}, so it needs cutting before rendering.`,
    );
  } else if (storyBudget && storyWords < storyBudget.minWords) {
    warnings.push(
      `The story is ${storyWords} words; the story segment needs at least ${storyBudget.minWords}.`,
    );
  }

  for (const segment of HADY_SHOW.segments) {
    if (segment.id === "story") continue;
    warnings.push(
      `${segment.id} is still empty and must be written by the show writer (${segment.minWords}-${segment.maxWords} words).`,
    );
  }

  if (!title) warnings.push("The episode needs an Arabic title.");
  if (!input.sourceLabel.trim() || !input.sourceUrl.trim()) {
    warnings.push("The source label and link are required before review.");
  }

  return {
    title,
    sourceLabel: input.sourceLabel.trim(),
    sourceUrl: input.sourceUrl.trim(),
    parts: {
      hook: "",
      advice: "",
      story: storyText,
      reflection: "",
      closing: "",
    },
    beats,
    warnings,
  };
}

/** True only when every segment has text; review and QA still gate rendering afterwards. */
export function isStoryEpisodeDraftComplete(draft: StoryEpisodeDraft): boolean {
  return HADY_SHOW.segments.every((segment) => {
    const text = draft.parts[segment.id]?.trim();
    return Boolean(text);
  });
}
