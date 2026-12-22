import assert from "node:assert/strict";
import {
  describeFilmSeedCollision,
  filmSeedCollision,
  filmSeedCollisionReason,
  isLiveFilmStatus,
} from "../../src/features/videos/services/film-seed-guard";

// Rule: a film that already exists is not seeded a second time under a new key.
//
// The keys the seeder writes carry the run (adhkar-evening:18, quran-khatmah:18:36,
// friday-hadith:2026-12-18), so the unique index on automation_key dedupes a run and nothing deduped
// the film. These are the two rows the production table carried on 2026-12-22 for one dhikr:
// ff016b46 under adhkar-evening:9 (12 December) and 4a06fd08 under a uuid-shaped key (20 December),
// same title, same words, two content ids.
const EXISTING_ROW = {
  id: "ff016b46-3772-4d8c-bd26-aad74fba2a04",
  title: "التسبيح والتحميد والتكبير بعد الصلاة",
  status: "completed",
  automation_key: "adhkar-evening:9",
};

// 1. THE SAME FILM UNDER ANOTHER DAY'S KEY IS REFUSED. This is the case that made 40 titles carry
//    more than one content id: the same dhikr handed out again by the rotation.
{
  const collision = filmSeedCollision([EXISTING_ROW], { automationKey: "adhkar-evening:18" });
  assert.ok(collision, "a film that already exists must collide");
  assert.equal(collision.kind, "same-film");
  assert.equal(collision.row.id, EXISTING_ROW.id);
  const reason = filmSeedCollisionReason(collision, { automationKey: "adhkar-evening:18", filmHash: "abc123" });
  assert.match(reason, /ff016b46-3772-4d8c-bd26-aad74fba2a04/, "the reason names the request that holds the film");
  assert.match(reason, /adhkar-evening:9/, "the reason names the key it holds it under");
  assert.doesNotMatch(reason, /معرّف محتوى ثالث/);
}

// 2. THE SAME KEY IS THE IDEMPOTENT CASE, not a duplicate: a run that asks twice for one slot.
{
  const collision = filmSeedCollision([EXISTING_ROW], { automationKey: "adhkar-evening:9" });
  assert.ok(collision);
  assert.equal(collision.kind, "same-key");
  assert.match(
    filmSeedCollisionReason(collision, { automationKey: "adhkar-evening:9", filmHash: "abc123" }),
    /له طلب بالفعل/,
    "the same key says the slot is already seeded rather than that a film was found",
  );
}

// 3. THE SAME KEY WINS OVER A DIFFERENT ONE. If both are present, the row this run wrote is the one
//    the refusal names, because it is the row an operator can act on.
{
  const other = { ...EXISTING_ROW, id: "other-row", automation_key: "adhkar-morning:5" };
  const collision = filmSeedCollision([other, EXISTING_ROW], { automationKey: "adhkar-evening:9" });
  assert.ok(collision);
  assert.equal(collision.kind, "same-key");
  assert.equal(collision.row.id, EXISTING_ROW.id);
}

// 4. A FAILED FILM MAY BE SEEDED AGAIN. The guard refuses duplicates, not retries.
{
  assert.equal(filmSeedCollision([{ ...EXISTING_ROW, status: "failed" }], { automationKey: "adhkar-evening:18" }), null);
  assert.equal(isLiveFilmStatus("failed"), false);
  assert.equal(isLiveFilmStatus("cancelled"), false);
}

// 5. AN UNKNOWN STATUS COUNTS AS LIVE. A guard that fails open is a guard that does not fire.
{
  assert.ok(filmSeedCollision([{ ...EXISTING_ROW, status: "awaiting_review" }], { automationKey: "x" }));
  assert.ok(filmSeedCollision([{ ...EXISTING_ROW, status: null }], { automationKey: "x" }));
  assert.equal(isLiveFilmStatus("published"), true);
}

// 6. NO ROW IS NOT A COLLISION. A guard that refuses when nothing exists is worse than the
//    duplicates it prevents: it would stop every new film.
{
  assert.equal(filmSeedCollision([], { automationKey: "adhkar-evening:18" }), null);
  assert.equal(filmSeedCollision(null, { automationKey: "adhkar-evening:18" }), null);
  assert.equal(filmSeedCollision(undefined, { automationKey: "adhkar-evening:18" }), null);
}

// 7. A ROW WITH NO AUTOMATION KEY IS STILL A FILM. 42 queue rows carried a uuid-shaped key on
//    2026-12-22 because the request behind them had no key at all; the film is what matters.
{
  const keyless = { ...EXISTING_ROW, automation_key: null };
  const collision = filmSeedCollision([keyless], { automationKey: "adhkar-evening:18" });
  assert.ok(collision);
  assert.equal(collision.kind, "same-film");
  assert.match(filmSeedCollisionReason(collision, { automationKey: "adhkar-evening:18", filmHash: "abc123" }), /بلا مفتاح تشغيل/);
}

// 8. THE LOG LINE SAYS WHICH FILM, so a run's log is readable without the database.
{
  const collision = filmSeedCollision([EXISTING_ROW], { automationKey: "adhkar-evening:18" });
  assert.ok(collision);
  const line = describeFilmSeedCollision(collision, "0123456789abcdef");
  assert.match(line, /0123456789ab/);
  assert.match(line, /ff016b46-3772-4d8c-bd26-aad74fba2a04/);
  assert.match(line, /refusing a second content id/);
}

console.log("film-seed-guard: ok");
