export const AI_VISUAL_POLICY_VERSION = "2026-12-10-source-locked-v2";

export const AI_VISUAL_POLICY_TEXT =
  "Respectful, contemplative visuals only; no depictions of prophets or sacred figures; no invented Arabic scripture; no invented religious quotations; no embedded subtitles in the generated scene; use the supplied verified source only as factual context.";

/**
 * v2 addition: the tafsir often grounds a consequence in an act of Allah, such
 * as sealing a heart, veiling sight, withholding success or punishing. A lesson
 * that keeps only the human cause and drops the actor turns that act into a
 * self-acting rule of nature, which is a different claim about God. The lesson
 * may still name the human cause; it may not remove the divine actor.
 */
export const AI_DIVINE_ATTRIBUTION_RULE =
  "إذا نسب التفسير فعلًا إلى الله (الختم، الحجب، الهداية، الحرمان من التوفيق، العذاب) فحافظ على هذه النسبة في التأمل والكابشن، ولا تعِد صياغتها كقاعدة طبيعية تعمل من تلقاء نفسها. يجوز ذكر سبب الإنسان، ولا يجوز إزالة الفاعل الإلهي.";

export function aiVisualPolicyPromptLine() {
  return "Visual policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_VISUAL_POLICY_TEXT;
}

export function aiDivineAttributionPromptLine() {
  return "Attribution policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_DIVINE_ATTRIBUTION_RULE;
}
