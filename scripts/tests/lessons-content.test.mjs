import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'content', 'lessons');
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
assert.ok(files.length >= 2, 'expected a tajweed and a fiqh track file');

const tracks = files.map((file) => JSON.parse(readFileSync(path.join(dir, file), 'utf8')));
const byTrack = new Map(tracks.map((track) => [track.track, track]));

const tajweed = byTrack.get('tajweed');
assert.ok(tajweed, 'tajweed track must exist');
assert.equal(tajweed.lessons.length, 12, 'tajweed must ship 12 lessons');
for (const lesson of tajweed.lessons) {
  assert.ok(lesson.id && lesson.slug && lesson.title, 'every lesson needs id, slug and title');
  assert.ok(Array.isArray(lesson.rules) && lesson.rules.length >= 2, `${lesson.id} needs at least two rules`);
  for (const rule of lesson.rules) {
    assert.ok(rule.title && rule.body, `${lesson.id} has an empty rule`);
  }
  assert.ok(lesson.drill && lesson.drill.length > 10, `${lesson.id} needs a drill`);
  assert.notEqual(lesson.published, false, `${lesson.id} is marked unpublished but has content`);
}
assert.deepEqual(
  tajweed.lessons.map((lesson) => lesson.order),
  [...Array(12)].map((_, index) => index + 1),
  'tajweed lessons must be ordered 1..12 with no gaps',
);

const fiqh = byTrack.get('fiqh');
assert.ok(fiqh, 'fiqh curriculum must exist');
assert.equal(fiqh.lessons.length, 48, 'fiqh curriculum must list 48 lessons');
assert.equal(fiqh.units.length, 8, 'fiqh curriculum must have 8 units');
// The fiqh track is published lesson by lesson once its rulings carry their
// evidence, so the guard is on that evidence rather than on a draft flag.
const degree = /صحيح|حسن|ضعيف|صححه|حسّنه|حسنه|ضعّفه|ضعفه|متفق عليه|مختلف في تصحيحه/;
for (const lesson of fiqh.lessons) {
  if (!lesson.published) {
    assert.equal(lesson.body, null, `${lesson.id} must not carry an unreviewed ruling`);
    continue;
  }
  assert.ok(Array.isArray(lesson.rules) && lesson.rules.length >= 2, `${lesson.id} is published without its rulings`);
  assert.ok(lesson.summary && lesson.drill, `${lesson.id} is published without a summary or a drill`);
  for (const rule of lesson.rules) {
    assert.ok(rule.title && rule.body, `${lesson.id} has an empty rule`);
    if (rule.body.includes("رواه")) {
      assert.match(rule.body, degree, `${lesson.id} cites a hadith without its degree and who graded it`);
    }
  }
}
const unitLessons = fiqh.units.flatMap((unit) => unit.lessons);
assert.equal(unitLessons.length, 48, 'units must reference all 48 lessons');

// No duplicate ids or slugs anywhere: routes are built from them.
const ids = tracks.flatMap((track) => track.lessons.map((lesson) => `${track.track}/${lesson.id}`));
assert.equal(new Set(ids).size, ids.length, 'duplicate lesson id');
const routes = tracks.flatMap((track) => track.lessons.map((lesson) => `${track.track}/${lesson.slug}`));
assert.equal(new Set(routes).size, routes.length, 'duplicate lesson slug');

console.log('lessons content: ok');
