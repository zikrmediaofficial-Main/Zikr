/**
 * An article without a shelf cannot be scheduled, and the person scheduling it is told now.
 *
 * On 19 December two articles were scheduled and neither published:
 *   ee8ff466 scheduled 08:03Z - "Scheduled article 9bb0e9cb has no shelf (articles.category_id is
 *   null); publication was blocked", and 60191877 at 03:08Z with the same sentence for d1965abe.
 * The publisher was right to refuse them. The defect is where the refusal happened: hours later,
 * in a queue row nobody reads, long after the person who scheduled it had left the screen.
 *
 * The rule this test holds is the one the recitation gate already follows: refuse at the earliest
 * point where a human is present, not at the last point where nobody is. That means the guard has
 * to run BEFORE the queue row is written, and it has to name what is missing.
 *
 * It reads the source rather than calling the action, because the action needs an admin session,
 * a rate limiter and a database - and because the thing that can silently rot is the ORDER of the
 * guard against the insert, which is visible in the source and nowhere else.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SOURCE = "src/app/(ar)/admin/content-actions.ts";

function main() {
  const source = readFileSync(SOURCE, "utf8");

  assert.match(
    source,
    /"id,published,metadata,category_id"/,
    "the schedule action must read the article's category, or it cannot tell whether it has a shelf",
  );

  const guardIndex = source.indexOf("if (!target.category_id)");
  assert.ok(guardIndex > -1, "the schedule action must refuse an article with no category");

  const insertIndex = source.indexOf('await supabaseServerAdminRequest("/rest/v1/content_publish_queue"');
  assert.ok(insertIndex > -1, "the schedule action must still write the queue row");
  assert.ok(
    guardIndex < insertIndex,
    "the refusal must come BEFORE the queue row is written: refusing after the insert leaves a row that cannot publish",
  );

  const guard = source.slice(guardIndex, source.indexOf("}", guardIndex) + 1);
  assert.match(
    guard,
    /قسم/,
    "the refusal must say what is missing (a category) in the language the admin panel speaks",
  );
  assert.match(
    guard,
    /سيرفضه|النشر/,
    "the refusal must say what would otherwise happen, so the reason is not just a rule",
  );

  // A shelf that is present but unknown to the taxonomy is worse than a missing one: the article
  // publishes and appears in no section, which looks like success.
  const taxonomyIndex = source.indexOf("article_categories?id=eq.");
  assert.ok(taxonomyIndex > -1, "the action must check the shelf against the taxonomy, not only for null");
  assert.ok(
    taxonomyIndex > guardIndex && taxonomyIndex < insertIndex,
    "the taxonomy check must sit with the shelf guard, before the queue row",
  );
  assert.match(
    source.slice(taxonomyIndex, taxonomyIndex + 700),
    /لا يملكه أي تصنيف/,
    "the refusal must name the shelf it claimed and the fact that nothing owns it",
  );

  // The hold guard and the shelf guard answer different questions and both must survive: an
  // article can have a shelf and still be held, or be unheld and have no shelf.
  assert.ok(
    source.includes("automationPublicationHold"),
    "the explicit publication hold must not be replaced by the shelf guard",
  );

  console.log(
    "schedule-refuses-shelfless-article: OK — an article with no category is refused at the screen, not hours later in the queue",
  );
}

main();
