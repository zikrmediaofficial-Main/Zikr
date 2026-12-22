import {
  isVideoTemplateAssetAllowedForAudience,
  parseVideoTemplateConfig,
  type VideoTemplateAsset,
  type VideoTemplateAudience,
  type VideoTemplateConfig,
} from "./template-config";
import { inspectVideoAssetUse } from "./video-asset-registry";
import { isNearBlackVideoAsset } from "./video-asset-brightness";
import { versionedTemplateLabel } from "./video-template-version";

export type VideoTemplateCandidateInput = {
  templateId: string;
  slug: string;
  audience: VideoTemplateAudience;
  versionId: string;
  version: number;
  config: unknown;
};

export type VideoTemplateUsage = {
  templateId: string;
  category: string;
};

export type SelectedVideoTemplate = {
  templateId: string;
  templateSlug: string;
  templateVersionId: string;
  templateVersionNumber: number;
  templateVersion: string;
  templateAssetKey: VideoTemplateConfig["assetKey"];
  templateAudience: VideoTemplateAudience;
  templateMotion: VideoTemplateConfig["motion"];
  templateConfigSnapshot: VideoTemplateConfig;
  videoFormat: VideoTemplateConfig["defaultFormat"];
  resolution: "1080x1920" | "1920x1080";
};

export type SelectAutomatedVideoTemplateInput = {
  candidates: VideoTemplateCandidateInput[];
  usage: VideoTemplateUsage[];
  audience: VideoTemplateAudience;
  category: string;
  automationKey: string;
  /**
   * Rights topic used for the background filter. Defaults to the category;
   * original kids fiction passes "original-kids-fiction".
   */
  assetTopic?: string | null;
  /**
   * The template a video type names for its films, by slug. It wins only when it is a candidate that
   * already passed the audience, rights and near-black checks; otherwise the ranking decides as it
   * always has. Null is the behaviour before the types screen existed.
   */
  preferredTemplateSlug?: string | null;
};

/**
 * Suitability tiers per content category. Tier 0 is the best fit, then 1 and 2.
 * Every other general-audience template is tier 3: still eligible, so the whole
 * catalog is used, but only after better fits have been rotated through.
 * "layl" belongs to a specialised show and is never picked by the generic selector.
 */
const GENERAL_CATEGORY_TIERS: Record<string, readonly (readonly string[])[]> = {
  quran: [
    ["manuscript-library", "andalusian-arch", "geometric-mosaic", "sunlit-arch", "mosaic-blue"],
    ["heritage", "geometric", "marble", "emerald", "gold", "paper", "library"],
    ["calm", "dawn", "minimal-cream", "satin-night", "midnight-skyline"],
  ],
  hadith: [
    ["library", "manuscript-library", "paper", "minimal-cream", "olive-branch"],
    ["calm", "heritage", "marble", "sunlit-arch", "minimal-studio", "olive-grove"],
    ["dawn", "gold", "emerald", "botanical", "old-city"],
  ],
  adhkar: [
    ["olive-grove", "olive-branch", "botanical", "oasis-dawn", "dawn"],
    ["watercolor-sky", "mountain-dawn", "calm", "coastal-blue", "sunlit-arch", "rose"],
    ["paper", "minimal-cream", "emerald"],
  ],
  dua: [
    ["moonlit-sea", "lantern-glow", "dawn", "rose", "rainy-window", "watercolor-sky"],
    ["calm", "desert-rose", "oasis-dawn", "gold", "coastal-blue", "mountain-dawn"],
    // Dark renders are the likeliest to fail the near-black frame QA, so they come last.
    ["night", "starfield", "midnight-skyline", "satin-night"],
  ],
  story: [
    ["old-city", "desert-caravan", "heritage", "cinematic", "mountain-dawn", "desert-dusk"],
    ["oasis-dawn", "desert-rose", "starfield", "coastal-blue"],
    ["calm", "night"],
  ],
  other: [
    ["minimal-studio", "calm", "night", "lantern-glow", "paper"],
    ["dawn", "gold", "emerald", "marble", "minimal-cream", "heritage"],
  ],
};

const EXCLUDED_FROM_AUTOMATION = new Set<string>(["layl"]);
const TIER_WEIGHT = 300;
const CATEGORY_USE_WEIGHT = 400;
const GLOBAL_USE_WEIGHT = 10;

/**
 * Whether automation may use a background at all, and why not when it may not.
 *
 * One definition, used by the ranking and by the types screen, so the screen cannot offer a template the
 * worker will refuse. The screen showed every row of `video_templates`, including the ones excluded here,
 * and pinning one did nothing at all - the most confusing answer a control can give.
 */
export type TemplatePinVerdict = { pinnable: boolean; reasonAr: string | null };

export function templatePinVerdict(assetKey: string, audience: VideoTemplateAudience): TemplatePinVerdict {
  if (!isVideoTemplateAssetAllowedForAudience(assetKey as VideoTemplateAsset, audience)) {
    return {
      pinnable: false,
      reasonAr: audience === "kids" ? "خلفية غير مسموحة لقسم الأطفال" : "خلفية غير مسموحة للقسم العام",
    };
  }
  if (EXCLUDED_FROM_AUTOMATION.has(assetKey)) {
    return { pinnable: false, reasonAr: "مستبعدة من التوليد الآلي" };
  }
  if (isNearBlackVideoAsset(assetKey)) {
    return { pinnable: false, reasonAr: "خلفية شديدة السواد - تحت حد الإطار" };
  }
  return { pinnable: true, reasonAr: null };
}

const KIDS_CATEGORY_PREFERENCES = [
  "kids-adventure",
  "kids-nature",
  "kids-animals",
  "kids-forest",
  "kids-garden",
  "kids-space",
  "kids-ocean",
  "kids-classroom",
  "kids-neighborhood",
  "kids-playground",
  "kids-jungle",
  "kids-robotics",
  "kids-weather",
  "kids-workshop",
] as const;

function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function preferenceRank(
  assetKey: string,
  audience: VideoTemplateAudience,
  category: string,
): number {
  const normalized = category.trim().toLowerCase();
  if (audience === "kids") {
    const index = (KIDS_CATEGORY_PREFERENCES as readonly string[]).indexOf(assetKey);
    return index < 0 ? KIDS_CATEGORY_PREFERENCES.length : index;
  }
  const tiers = GENERAL_CATEGORY_TIERS[normalized] ?? GENERAL_CATEGORY_TIERS.other;
  const tier = tiers.findIndex((assets) => assets.includes(assetKey));
  return (tier < 0 ? tiers.length : tier) * TIER_WEIGHT;
}

/**
 * Deterministically selects an active immutable Template Studio version.
 * Category usage is weighted above total usage so templates rotate within a
 * content category while remaining reusable across other categories.
 */
export function selectAutomatedVideoTemplate(
  input: SelectAutomatedVideoTemplateInput,
): SelectedVideoTemplate | null {
  const category = input.category.trim().toLowerCase();
  const assetTopic = (input.assetTopic ?? input.category).trim().toLowerCase();
  const automationKey = input.automationKey.trim();
  if (!category || !automationKey) return null;

  const categoryUsage = new Map<string, number>();
  const totalUsage = new Map<string, number>();
  for (const row of input.usage) {
    if (!row.templateId) continue;
    totalUsage.set(row.templateId, (totalUsage.get(row.templateId) ?? 0) + 1);
    if (row.category.trim().toLowerCase() === category) {
      categoryUsage.set(row.templateId, (categoryUsage.get(row.templateId) ?? 0) + 1);
    }
  }

  const ranked = input.candidates.flatMap((candidate) => {
    if (
      !candidate.templateId ||
      !candidate.slug ||
      !candidate.versionId ||
      !Number.isInteger(candidate.version) ||
      candidate.version < 1 ||
      candidate.audience !== input.audience
    ) return [];

    const config = parseVideoTemplateConfig(candidate.config);
    if (!config) return [];
    // Audience, exclusion and near-black are the same three checks the types screen uses to say which
    // templates a type can pin, so a template the screen offers is exactly one this will accept.
    if (!templatePinVerdict(config.assetKey, candidate.audience).pinnable) return [];

    const categoryCount = categoryUsage.get(candidate.templateId) ?? 0;
    const globalCount = totalUsage.get(candidate.templateId) ?? 0;
    const rank = preferenceRank(config.assetKey, candidate.audience, category);
    const score = categoryCount * CATEGORY_USE_WEIGHT + globalCount * GLOBAL_USE_WEIGHT + rank;
    const tieBreak = stableHash(`${automationKey}|${candidate.slug}|${candidate.version}`);

    return [{
      candidate,
      config,
      score,
      tieBreak,
    }];
  });

  // A type can name the template its films are made in. The pin is answered here, before ranking, so
  // the choice is a fact rather than a weight: if the named template is a candidate that already
  // passed every eligibility check above, it wins and nothing else is considered. A pin that names no
  // candidate, or one the audience or the rights rules exclude, changes nothing - the ranking decides
  // exactly as it did before the setting existed.
  const pinnedSlug = input.preferredTemplateSlug?.trim().toLowerCase() || null;
  if (pinnedSlug) {
    const pinned = ranked.find(({ candidate }) => candidate.slug.trim().toLowerCase() === pinnedSlug);
    if (pinned) return describeSelection(pinned.candidate, pinned.config);
  }

  // Prefer templates whose background is registered for this topic on both the
  // public site and social, so the external-publication rights gate accepts the
  // finished video. Falls back to the full list when none qualify.
  const topicApproved = ranked.filter(({ config, candidate }) =>
    (["public_site", "social"] as const).every((destination) =>
      inspectVideoAssetUse({ assetKey: config.assetKey, audience: candidate.audience, destination, topic: assetTopic }).allowed,
    ),
  );
  if (topicApproved.length > 0) ranked.splice(0, ranked.length, ...topicApproved);

  ranked.sort((left, right) =>
    left.score - right.score ||
    left.tieBreak - right.tieBreak ||
    left.candidate.slug.localeCompare(right.candidate.slug),
  );

  const selected = ranked[0];
  if (!selected) return null;
  return describeSelection(selected.candidate, selected.config);
}

/**
 * One definition of a selection, so a pinned template and a ranked one are the
 * same shape. Written out rather than cast: a pin that forgot a field would
 * otherwise hand the film binder an undefined resolution or version label.
 */
function describeSelection(
  candidate: VideoTemplateCandidateInput,
  config: VideoTemplateConfig,
): SelectedVideoTemplate {
  return {
    templateId: candidate.templateId,
    templateSlug: candidate.slug,
    templateVersionId: candidate.versionId,
    templateVersionNumber: candidate.version,
    templateVersion: versionedTemplateLabel(candidate.slug, candidate.version),
    templateAssetKey: config.assetKey,
    templateAudience: candidate.audience,
    templateMotion: config.motion,
    templateConfigSnapshot: config,
    videoFormat: config.defaultFormat,
    resolution: config.defaultFormat === "vertical" ? "1080x1920" : "1920x1080",
  };
}

export function applyAutomatedVideoTemplateBinding(
  content: Record<string, unknown>,
  selection: SelectedVideoTemplate,
): Record<string, unknown> {
  return {
    ...content,
    audience: typeof content.audience === "string" && content.audience.trim() ? content.audience : selection.templateAudience,
    templateBindingMode: "studio",
    templateId: selection.templateId,
    templateSlug: selection.templateSlug,
    templateVersionId: selection.templateVersionId,
    templateVersionNumber: selection.templateVersionNumber,
    templateVersion: selection.templateVersion,
    templateAssetKey: selection.templateAssetKey,
    templateAudience: selection.templateAudience,
    templateMotion: selection.templateMotion,
    templateConfigSnapshot: selection.templateConfigSnapshot,
    videoFormat: selection.videoFormat,
    resolution: selection.resolution,
  };
}
