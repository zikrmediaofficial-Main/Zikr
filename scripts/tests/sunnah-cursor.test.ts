import assert from "node:assert/strict";
import {
  nextBookNumber,
  nextCollectionName,
  parseSunnahHadithsUrl,
  readBookNumbers,
  readCollectionNames,
  readNextPageNumber,
  sunnahHadithsUrl,
} from "../../supabase/functions/source-verified-content-agent/sunnah-cursor";
import { parseSourceItems } from "../../supabase/functions/source-verified-content-agent/parse-items";

// The live API has no bulk /v1/hadiths route; only per-book endpoints are valid.
assert.equal(
  parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths")?.collection,
  "bukhari",
);
assert.equal(
  parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths")?.book,
  "1",
);
assert.equal(parseSunnahHadithsUrl("https://api.sunnah.com/v1/hadiths?limit=100&page=1"), null);
assert.equal(parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/bukhari/books"), null);
assert.equal(parseSunnahHadithsUrl("http://api.sunnah.com/v1/collections/bukhari/books/1/hadiths"), null);
assert.equal(parseSunnahHadithsUrl("https://evil.example/v1/collections/bukhari/books/1/hadiths"), null);
assert.equal(parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/Bukhari/books/1/hadiths"), null);
assert.equal(parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/../x/books/1/hadiths"), null);
assert.equal(parseSunnahHadithsUrl(null), null);
assert.equal(
  parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/muslim/books/12/hadiths?page=3")?.page,
  3,
);
assert.equal(
  parseSunnahHadithsUrl("https://api.sunnah.com/v1/collections/muslim/books/12/hadiths?page=zero")?.page,
  1,
);

assert.equal(
  sunnahHadithsUrl({ collection: "bukhari", book: "1", page: 2 }),
  "https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths?limit=100&page=2",
);
assert.equal(
  sunnahHadithsUrl({ collection: "bukhari", book: "1", page: 0 }),
  "https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths?limit=100&page=1",
);
assert.equal(
  sunnahHadithsUrl({ collection: "bukhari", book: "1", page: 1 }, 500),
  "https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths?limit=100&page=1",
);

assert.equal(readNextPageNumber({ next: 2 }), 2);
assert.equal(readNextPageNumber({ next: null }), null, "a finished book has no next page");
assert.equal(readNextPageNumber({ next: "2" }), null);
assert.equal(readNextPageNumber({ next: 0 }), null);
assert.equal(readNextPageNumber(null), null);

assert.deepEqual(readBookNumbers({ data: [{ bookNumber: "1" }, { bookNumber: 2 }, { bookNumber: "x" }] }), ["1", "2"]);
assert.deepEqual(readBookNumbers({ data: "bad" }), []);
assert.equal(nextBookNumber(["1", "2", "3"], "1"), "2");
assert.equal(nextBookNumber(["1", "2", "3"], "3"), null, "the last book ends the collection");
assert.equal(nextBookNumber(["1", "2"], "9"), "1");
assert.equal(nextBookNumber([], "1"), null);

assert.deepEqual(
  readCollectionNames({ data: [{ name: "bukhari" }, { name: "muslim" }, { name: "../evil" }] }),
  ["bukhari", "muslim"],
);
assert.equal(nextCollectionName(["bukhari", "muslim"], "bukhari"), "muslim");
assert.equal(nextCollectionName(["bukhari", "muslim"], "muslim"), "bukhari", "collections wrap");
assert.equal(nextCollectionName([], "bukhari"), null);

// The live payload shape (grades on the language entry) still yields pending items.
const livePayload = {
  total: 7,
  limit: 2,
  previous: null,
  next: 2,
  data: [
    {
      collection: "bukhari",
      bookNumber: "1",
      chapterId: "1.00",
      hadithNumber: "1",
      hadith: [
        { lang: "en", body: "<p>Actions are judged by intentions.</p>", urn: 10 },
        {
          lang: "ar",
          chapterNumber: "1",
          chapterTitle: "بدء الوحي",
          urn: 100010,
          body: "<p>حَدَّثَنَا الْحُمَيْدِيُّ</p>",
          grades: [{ graded_by: "Al-Albani", grade: "صحيح" }],
        },
      ],
    },
  ],
};
const parsed = parseSourceItems({ parser_key: "sunnah_api" }, livePayload, "2026-12-02T00:00:00.000Z");
assert.equal(parsed.kind, "items");
if (parsed.kind === "items") {
  assert.equal(parsed.items.length, 1, "only the Arabic source text is queued");
  assert.equal(parsed.items[0].externalId, "sunnah:bukhari:1");
  assert.equal(parsed.items[0].body, "حَدَّثَنَا الْحُمَيْدِيُّ");
  assert.deepEqual(parsed.items[0].metadata.grades, [{ graded_by: "Al-Albani", grade: "صحيح" }]);
  assert.equal(parsed.items[0].metadata.chapterTitle, "بدء الوحي");
}

console.log("sunnah cursor contracts pass");
