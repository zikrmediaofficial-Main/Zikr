/**
 * Resolves the visual-asset rights topic a video request is checked against.
 *
 * Most requests use their editorial category as the topic. Original kids
 * fiction episodes are stored under the generic "other" category so the
 * general editorial taxonomy stays unchanged, but their visuals are only
 * registered for the kids topics. This maps that content to the registered
 * "original-kids-fiction" topic instead of widening any asset registration or
 * rights rule: the asset still has to be registered for the topic, approved for
 * the audience, and cleared for the destination.
 */
export const ORIGINAL_KIDS_FICTION_ASSET_TOPIC = "original-kids-fiction";

const ORIGINAL_KIDS_FICTION_MARKERS = new Set([
  "original_kids_fiction",
  "original-kids-fiction",
  "original_kids_story",
  "original-kids-story",
  "kids_story_episode",
  "kids-story-episode",
]);

function marker(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function resolveVideoAssetTopic(input: {
  category: string;
  audience?: unknown;
  contentType?: unknown;
  sourceType?: unknown;
  aiMode?: unknown;
}): string {
  const category = input.category.trim().toLowerCase();
  // Only kids content can ever reach a kids topic; everything else keeps its
  // editorial category.
  if (marker(input.audience) !== "kids") return category;
  const isOriginalKidsFiction = [input.contentType, input.sourceType, input.aiMode]
    .map(marker)
    .some((value) => ORIGINAL_KIDS_FICTION_MARKERS.has(value));
  return isOriginalKidsFiction ? ORIGINAL_KIDS_FICTION_ASSET_TOPIC : category;
}
