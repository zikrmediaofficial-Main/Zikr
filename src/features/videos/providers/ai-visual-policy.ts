export const AI_VISUAL_POLICY_VERSION = "2026-12-11-source-locked-v3";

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

/**
 * v3, from the owner's review of the first approved reflection: use the tafsir's
 * own wording where it has one, and do not soften a statement the tafsir makes.
 * The second rule names the tense on purpose: «قد» with the past verb affirms,
 * while «قد» with the present can read as "sometimes", so banning «قد» outright
 * would throw away a construction that is correct and often preferable.
 */
export const AI_TAFSIR_WORDING_RULE =
  "استخدم صياغة التفسير نفسه في الألفاظ الشرعية عندما يوفّرها، فلفظ المصدر أولى من مرادفه: إن قال التفسير «فلم يوفّقهم للهدى» فاذكر «الهدى» ولا تستبدلها بـ«البصيرة». والمثال للتوضيح لا للتقييد.";

export const AI_NO_HEDGING_RULE =
  "لا تُضعِف حكمًا قاطعًا في النص بصيغة احتمال. و«قد» الداخلة على المضارع تفيد التقليل فلا تُستخدم في موضع أثبته التفسير، و«قد» الداخلة على الماضي للتحقيق فاستخدامها سليم. وليكن التحرّز في الالتزام بحدود المصدر لا في تخفيف لفظه.";

export function aiTafsirWordingPromptLine() {
  return "Wording policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_TAFSIR_WORDING_RULE;
}

export function aiNoHedgingPromptLine() {
  return "Certainty policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_NO_HEDGING_RULE;
}

export function aiVisualPolicyPromptLine() {
  return "Visual policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_VISUAL_POLICY_TEXT;
}

export function aiDivineAttributionPromptLine() {
  return "Attribution policy version: " + AI_VISUAL_POLICY_VERSION + ". " + AI_DIVINE_ATTRIBUTION_RULE;
}
