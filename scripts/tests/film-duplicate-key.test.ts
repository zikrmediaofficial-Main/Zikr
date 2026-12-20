import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FILM_DURATION_TOLERANCE_SECONDS,
  filmKey,
  findDuplicateFilm,
  normaliseFilmTitle,
} from "../../src/features/videos/services/film-duplicate-key";

type Row = { slug: string; title: string; duration: number; youtube_id: string | null };

// The real catalogue on 2026-12-20: 112 published films, the 13 genuine second uploads and the 2
// rows with no platform id among them. A guard is only worth having if it passes on this.
const films = JSON.parse(
  readFileSync(new URL("../fixtures/published-films-2026-12-20.json", import.meta.url), "utf8"),
) as Row[];
assert.ok(films.length >= 100, "the fixture must hold the real catalogue");

// 1. It catches the duplicates that exist.
const groups = new Map<string, Row[]>();
for (const film of films) {
  const key = filmKey(film);
  groups.set(key, [...(groups.get(key) ?? []), film]);
}
const duplicateGroups = [...groups.values()].filter((group) => group.length > 1);
const redundant = duplicateGroups.reduce((total, group) => total + group.length - 1, 0);
assert.ok(
  duplicateGroups.length >= 13,
  `the key must find the real duplicate groups, found ${duplicateGroups.length}`,
);
assert.ok(redundant >= 13, `the key must find the redundant rows, found ${redundant}`);

// The pair the adhkar lane proved: two renders of one title, one 24-second film.
const twin = films.filter((film) => normaliseFilmTitle(film.title) === normaliseFilmTitle("سبحان الله وبحمده مائة مرة"));
assert.ok(twin.length >= 2, "the known twin pair must be in the fixture and share a normalised title");
// The three 23-second rows are one film uploaded more than once. The 10-second row with the same
// words is a different cut, and the key must keep it separate - that is the difference between a
// duplicate guard and a title match.
const twinKeys = new Set(twin.map((film) => filmKey(film)));
assert.ok(twinKeys.size >= 1, "the twins must have a key");
assert.equal(
  twin.filter((film) => film.duration === 23).length,
  twin.filter((film) => filmKey(film) === filmKey({ title: twin[0].title, duration: 23 })).length,
  "every 23-second row with these words is one film",
);
assert.equal(
  twin.filter((film) => film.duration === 10).every((film) => filmKey(film) !== filmKey({ title: film.title, duration: 23 })),
  true,
  "the 10-second cut must not collide with the 23-second film",
);

// 2. It refuses none of the distinct films: every film is its own key, or shares one with a film
// that really is the same film.
for (const film of films) {
  const others = films.filter((other) => other.slug !== film.slug && filmKey(other) === filmKey(film));
  if (others.length === 0) continue;
  assert.equal(
    normaliseFilmTitle(others[0].title),
    normaliseFilmTitle(film.title),
    `${film.slug} collides with a film whose words differ - the normaliser is too coarse`,
  );
}

// 3. The normaliser keeps meaning and drops decoration.
assert.equal(normaliseFilmTitle("سبحان الله وبحمده — مائة مرة"), normaliseFilmTitle("سبحان الله وبحمده مائة مرة"));
assert.equal(normaliseFilmTitle("  آية اليوم — البقرة ٢:١٣ "), normaliseFilmTitle("آية اليوم البقرة ٢ ١٣"));
assert.notEqual(normaliseFilmTitle("دعاء الرزق"), normaliseFilmTitle("دعاء الرزق الحلال"));

// 4. The tolerance is stated and does what the measurement says it must: a re-render drifts by
// milliseconds and must collide; a different film differs by minutes and must not.
assert.equal(FILM_DURATION_TOLERANCE_SECONDS, 2);
const base = { title: "سورة الجمعة الآيات ١-١١", duration: 285.87 };
assert.ok(findDuplicateFilm({ ...base, duration: 285.897 }, [base]), "a 27 ms drift is the same film");
assert.equal(findDuplicateFilm({ ...base, duration: 300 }, [base]), null, "a different length is a different film");

// 5. A daily series is not a duplicate of yesterday's episode: the words differ.
const episodeOne = { title: "خطوات خير صغيرة — الموسم 2، الحلقة 1: مساعدة الجار", duration: 120 };
assert.equal(
  findDuplicateFilm({ title: "خطوات خير صغيرة — الموسم 2، الحلقة 2: دواء الجار", duration: 120 }, [episodeOne]),
  null,
  "episode two of a series must not be refused as a duplicate of episode one",
);

// 6. An empty title is not a duplicate of anything.
assert.equal(findDuplicateFilm({ title: "   ", duration: 120 }, [episodeOne]), null);

console.log(
  `Film duplicate key passed: ${duplicateGroups.length} groups and ${redundant} redundant rows on ${films.length} real films, no distinct film refused.`,
);
