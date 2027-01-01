import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveStaleTranslationQueueRecovery } from "../../src/features/articles/services/translation-queue-recovery";

const completedArticle = {
  published: true,
  title_en: "A verified English title",
  summary_en: "A concise English summary",
  content_en: "A complete English article body.",
};

const recovered = resolveStaleTranslationQueueRecovery({
  article: completedArticle,
  sourceHashMatches: true,
});
assert.deepEqual(recovered, {
  status: "generated",
  draftPayload: {
    title_en: "A verified English title",
    summary_en: "A concise English summary",
    content_en: "A complete English article body.",
  },
});

assert.equal(
  resolveStaleTranslationQueueRecovery({
    article: completedArticle,
    sourceHashMatches: false,
  }).status,
  "failed",
  "a stale worker must not finalize a translation for a changed Arabic source",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({
    article: { ...completedArticle, published: false },
    sourceHashMatches: true,
  }).status,
  "failed",
  "a translation for an unpublished article must not be reconciled as generated",
);

const generatedDraft = {
  ...completedArticle,
  published: false,
  category_id: "a28d9b3b-f9bd-4801-aa14-01a564cc1b54",
  metadata: { automation: "written-content-v2" },
  content_en: "English ".repeat(225),
};
const recoveredDraft = resolveStaleTranslationQueueRecovery({ article: generatedDraft, sourceHashMatches: true });
assert.equal(recoveredDraft.status, "generated", "a classified written-content-v2 draft may recover its stale translation lease before publication");
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, category_id: null }, sourceHashMatches: true }).status,
  "failed",
  "an unpublished generated article without a shelf must not recover a translation claim",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, metadata: { automation: "other" } }, sourceHashMatches: true }).status,
  "failed",
  "unpublished non-generated drafts must not be exposed by translation recovery",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, content_en: "too short" }, sourceHashMatches: true }).status,
  "failed",
  "a generated draft body below 1,800 characters must not be finalized",
);

const generatedDraft = {
  ...completedArticle,
  published: false,
  category_id: "a28d9b3b-f9bd-4801-aa14-01a564cc1b54",
  metadata: { automation: "written-content-v2" },
  content_en: "A".repeat(1800),
};
const recoveredDraft = resolveStaleTranslationQueueRecovery({ article: generatedDraft, sourceHashMatches: true });
assert.equal(recoveredDraft.status, "generated", "a classified written-content-v2 draft may recover a stale translation lease before publication");
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, category_id: null }, sourceHashMatches: true }).status,
  "failed",
  "an unpublished generated article without an editorial shelf must not recover its translation queue row",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, metadata: { automation: "other" } }, sourceHashMatches: true }).status,
  "failed",
  "unpublished non-generated drafts must not be exposed by translation recovery",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({ article: { ...generatedDraft, content_en: "too short" }, sourceHashMatches: true }).status,
  "failed",
  "a generated draft body below the publication-quality floor must not be finalized",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({
    article: { ...completedArticle, content_en: null },
    sourceHashMatches: true,
  }).status,
  "failed",
  "partial English fields must remain retryable rather than being marked generated",
);
assert.equal(
  resolveStaleTranslationQueueRecovery({
    article: null,
    sourceHashMatches: false,
  }).status,
  "failed",
  "a deleted source article must not leave a permanently processing queue row",
);

const translationWorker = readFileSync("scripts/translate-published-articles-en.ts", "utf8");
const draftWorkflow = readFileSync(".github/workflows/translate-generated-article-drafts.yml", "utf8");
assert.ok(translationWorker.includes("TRANSLATION_UNPUBLISHED_GENERATED_DRAFTS"), "draft translation mode must be explicitly opt-in");
assert.ok(translationWorker.includes("metadata->>automation=eq.written-content-v2"), "only generated draft articles are eligible");
assert.ok(translationWorker.includes("category_id=not.is.null"), "draft translation requires an editorial shelf");
assert.ok(translationWorker.includes("hasPublishableAutomatedArticleTranslation"), "generated English must meet the publisher quality gate");
assert.ok(draftWorkflow.includes("cron-worker - ZIKR Site Content Publisher"), "successful content publishing should wake the draft translator");
assert.ok(draftWorkflow.includes("TRANSLATION_UNPUBLISHED_GENERATED_DRAFTS: true"), "the workflow must enable only the restricted draft query");
assert.ok(draftWorkflow.includes("environment: production"), "translation must use protected production credentials");
assert.ok(translationWorker.includes("systemInstruction: ARTICLE_TRANSLATION_SYSTEM_INSTRUCTION"),
  "translation rules must use Gemini's system-instruction channel");
assert.ok(translationWorker.includes("return JSON.stringify({"),
  "Arabic article fields must be serialized as source data");
assert.ok(translationWorker.includes("contentAr: article.content_ar"),
  "the complete Arabic source must remain available as data for faithful translation");
assert.ok(translationWorker.includes("TRANSLATION_UNPUBLISHED_GENERATED_DRAFTS"), "unpublished draft translation mode must be opt-in");
assert.ok(translationWorker.includes("metadata->>automation=eq.written-content-v2"), "draft selection must be restricted to generated articles");
assert.ok(translationWorker.includes("category_id=not.is.null"), "draft selection must require an editorial shelf");
assert.ok(translationWorker.includes("hasPublishableAutomatedArticleTranslation"), "generated translations must meet the publication-quality floor before being stored");

const draftWorkflow = readFileSync(".github/workflows/translate-generated-article-drafts.yml", "utf8");
assert.ok(draftWorkflow.includes("cron-worker - ZIKR Site Content Publisher"), "successful site publishing should wake the draft translator");
assert.ok(draftWorkflow.includes("TRANSLATION_UNPUBLISHED_GENERATED_DRAFTS: true"), "the scheduled worker must explicitly enable only the protected draft mode");
assert.ok(draftWorkflow.includes("environment: production"), "translation must use the protected production environment");

assert.ok(!translationWorker.includes("CONTENT_AR:"),
  "article text must not be concatenated into the instruction prompt");

console.log("Stale translation queue recovery contracts passed.");
