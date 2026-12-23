/**
 * A committed article is approved by construction - and "approved" is not "always served".
 *
 * The 1,800-character floor in PUBLIC_CONTENT_THRESHOLDS.article exists because a database row
 * nobody reviewed needs something standing in for a reviewer. It was also being applied to
 * articles written in this repository and merged through review, and that is the wrong question
 * to ask of them: a person wrote the body and a review put its name on the merge, which is a
 * stronger signal than any stored status column. Fifteen committed articles sat between 1,313 and
 * 1,621 characters and were dark on the floor alone while their English siblings served.
 *
 * So the rule is the origin, not the length: a body that lives in this repository publishes
 * without the floor, a body that arrives at runtime still has to clear it. What does NOT change
 * is that a body has to be a body. An empty string, a whitespace-only string and a known
 * placeholder are refused whatever the origin, because "a committed article is approved" must
 * never quietly become "a committed article is always served".
 *
 * The list below is closed on purpose. If a sixteenth committed article falls under the floor,
 * this test fails and names it, so the answer to "which articles does the approval publish?"
 * stays a list somebody wrote down rather than a number that drifts.
 */
import assert from "node:assert/strict";
import {
  hasRealEditorialBody,
  isPublishableEditorialBody,
  normalizedText,
  PUBLIC_CONTENT_THRESHOLDS,
} from "../../src/lib/content-quality";
import { staticArticles } from "../../src/features/articles/data/articles";
import { extendedEditorialArticles } from "../../src/features/articles/data/extended-editorial";
import { longformEditorialArticles } from "../../src/features/articles/data/longform-editorial";
import { adsenseEditorialArticles } from "../../src/features/articles/data/adsense-editorial";

const FLOOR = PUBLIC_CONTENT_THRESHOLDS.article;

/** The 15 committed articles this rule publishes, shortest first. Written out, not derived. */
const PUBLISHED_BY_APPROVAL = [
  "read-seerah-with-source-awareness",
  "reading-islamic-history-event-narrative-lesson",
  "islamic-ethics-for-online-disagreement",
  "study-companions-with-context",
  "gratitude-from-noticing-to-action",
  "realistic-time-management-with-worship",
  "thirty-minute-family-quran-session",
  "six-week-islamic-learning-plan",
  "repentance-from-regret-to-repair",
  "teaching-quran-to-children-routine",
  "check-hadith-attribution-not-just-meaning",
  "understanding-digital-prayer-times",
  "dua-etiquette-and-understanding",
  "build-referenced-morning-evening-adhkar-routine",
  "restart-quran-reading-after-a-break",
].sort();

const PLACEHOLDER = "Original Arabic editorial article prepared for Zikr.";

/**
 * One row per outcome the predicate can produce. Every row names the single fixture that
 * produces it, so a failure lands on the outcome that broke rather than on whichever assertion
 * happened to run next.
 */
const outcomes: Array<{
  what: string;
  body: string;
  origin: "committed" | "row";
  expected: boolean;
}> = [
  // A committed body under the floor: the case this change exists for.
  { what: "committed body of 1,313 characters", body: "ا".repeat(1313), origin: "committed", expected: true },
  // The same body as a runtime row: the floor still refuses it.
  { what: "row body of 1,313 characters", body: "ا".repeat(1313), origin: "row", expected: false },
  // The floor is a floor, not a suggestion, for rows.
  { what: "row body of 1,799 characters", body: "ا".repeat(1799), origin: "row", expected: false },
  { what: "row body of exactly 1,800 characters", body: "ا".repeat(1800), origin: "row", expected: true },
  // Refusals that no origin buys past.
  { what: "committed empty body", body: "", origin: "committed", expected: false },
  { what: "committed whitespace-only body", body: "  \n\t  \n ", origin: "committed", expected: false },
  { what: "committed placeholder body", body: PLACEHOLDER, origin: "committed", expected: false },
  { what: "committed placeholder padded past the floor", body: `${PLACEHOLDER} ${"ا".repeat(2000)}`, origin: "committed", expected: false },
  { what: "row placeholder padded past the floor", body: `${PLACEHOLDER} ${"ا".repeat(2000)}`, origin: "row", expected: false },
  { what: "row empty body", body: "", origin: "row", expected: false },
];

const failures: string[] = [];
for (const outcome of outcomes) {
  const actual = isPublishableEditorialBody(outcome.body, outcome.origin);
  if (actual !== outcome.expected) {
    failures.push(`${outcome.what}: expected ${outcome.expected}, got ${actual}`);
  }
}
assert.deepEqual(failures, [], `the approval rule disagrees with its own outcomes:\n${failures.join("\n")}`);

// hasRealEditorialBody is the row rule under its old name, and must stay that.
assert.equal(hasRealEditorialBody("ا".repeat(1313)), false, "hasRealEditorialBody is the floor for rows and must not admit a short body");
assert.equal(hasRealEditorialBody("ا".repeat(FLOOR)), true, "hasRealEditorialBody must admit a body at the floor");

/** Everything the article service treats as committed content. */
const committed = [
  ...staticArticles,
  ...adsenseEditorialArticles,
  ...extendedEditorialArticles,
  ...longformEditorialArticles,
];

assert.ok(committed.length > 50, `the committed article modules lost content: ${committed.length} articles`);

const underFloor = committed
  .filter((article) => normalizedText(article.content_ar ?? article.content).length < FLOOR)
  .map((article) => article.slug)
  .sort();

assert.deepEqual(
  underFloor,
  PUBLISHED_BY_APPROVAL,
  "the set of committed articles under the floor changed: every slug here is published by the approval rule, so the list and the PR body have to name it",
);

// The pair that IS the change: one body, two origins, two answers.
const notPublishedAsRows: string[] = [];
const notPublishedAsCommitted: string[] = [];
for (const slug of PUBLISHED_BY_APPROVAL) {
  const article = committed.find((candidate) => candidate.slug === slug);
  assert.ok(article, `the approval list names ${slug}, which is not in the committed modules`);
  const body = article.content_ar ?? article.content;
  if (!isPublishableEditorialBody(body, "committed")) notPublishedAsCommitted.push(slug);
  if (isPublishableEditorialBody(body, "row")) notPublishedAsRows.push(slug);
}
assert.deepEqual(notPublishedAsCommitted, [], `committed articles still refused after approval:\n${notPublishedAsCommitted.join("\n")}`);
assert.deepEqual(notPublishedAsRows, [], `these were published as rows, so the floor was never what excluded them:\n${notPublishedAsRows.join("\n")}`);

console.log(
  `[article-committed-approval] ${PUBLISHED_BY_APPROVAL.length} committed articles publish on approval, ${outcomes.length} outcomes checked`,
);
