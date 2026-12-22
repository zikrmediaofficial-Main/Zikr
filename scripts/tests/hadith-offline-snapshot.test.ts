import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createOfflineHadithSnapshotLoader,
  getOfflineHadithRowsForBook,
  normalizeOfflineHadithSnapshot,
} from "../../src/features/hadith/services/offline-hadith-loader";
import { planHadithHydration } from "../../src/lib/offline-hadith-plan";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as unknown;
const booksPayload = readJson("public/offline-content/v1/hadith_books.json");
const manifest = readJson("public/offline-content/v1/manifest.json") as {
  datasets?: Record<string, { path?: string; count?: number; source?: string; stale?: boolean } | undefined>;
};
assert.ok(Array.isArray(booksPayload));
// The corpus ships either as one file (legacy) or one file per book (the split). The test follows
// whichever the manifest declares, and asserts the count of whichever it read - the invariant is
// "the committed rows match the committed manifest", not the file layout.
// The test asks the same module the app asks, rather than deciding the shape itself: a pack that
// carries the corpus both ways must be refused here too, and a test with its own ternary would
// pick one and pass.
const hadithPlan = planHadithHydration({
  datasets: Object.fromEntries(
    Object.entries(manifest.datasets ?? {}).map(([name, definition]) => [
      name,
      definition ? { path: String(definition.path), count: Number(definition.count) || 0 } : undefined,
    ]),
  ),
});
const hadithPayload = hadithPlan.legacy
  ? (readJson(`public${hadithPlan.legacy.path}`) as unknown[])
  : hadithPlan.books.flatMap(([, definition]) => readJson(`public${definition.path}`) as unknown[]);
const declaredCount = hadithPlan.legacy
  ? hadithPlan.legacy.count
  : hadithPlan.books.reduce((total, [, definition]) => total + definition.count, 0);
assert.ok(Array.isArray(hadithPayload));
assert.equal(
  hadithPayload.length,
  declaredCount,
  "the raw offline hadith corpus must match its committed manifest count",
);

const snapshot = normalizeOfflineHadithSnapshot(booksPayload, hadithPayload);
assert.equal(
  snapshot.hadiths.length,
  hadithPayload.length,
  "all current published offline hadith rows must map to a known book without duplicate book/number pairs",
);
assert.ok(snapshot.books.length >= 5, "the offline snapshot must contain the expected multi-book catalogue");
assert.ok(snapshot.hadiths.every(row => row.published === true && row.text_ar.length > 0));

const bukhari = getOfflineHadithRowsForBook(snapshot, "bukhari");
assert.ok(bukhari, "Sahih al-Bukhari must remain readable from the local snapshot");
assert.ok(bukhari.rows.length > 0);
assert.ok(bukhari.rows.every(row => row.book_id === bukhari.book.id && row.published));
for (let i = 1; i < bukhari.rows.length; i += 1) {
  assert.ok(
    Number(bukhari.rows[i - 1].hadith_number) <= Number(bukhari.rows[i].hadith_number),
    "offline book rows must be sorted by hadith number",
  );
}
assert.equal(getOfflineHadithRowsForBook(snapshot, "not-a-real-book"), null);

const bookId = "book-1";
const synthetic = normalizeOfflineHadithSnapshot(
  [{ id: bookId, slug: "test", name_ar: "كتاب اختباري", name_en: null, hadith_count: 2 }],
  [
    { book_id: bookId, hadith_number: "2", text_ar: "حديث ثان", published: true },
    { book_id: bookId, hadith_number: "1", text_ar: "حديث أول", published: true },
    { book_id: bookId, hadith_number: "3", text_ar: "حديث مخفي", published: false },
    { book_id: "unknown-book", hadith_number: "4", text_ar: "كتاب مجهول", published: true },
    { book_id: bookId, hadith_number: "1", text_ar: "نسخة مكررة", published: true },
  ],
);
assert.deepEqual(
  getOfflineHadithRowsForBook(synthetic, "test")?.rows.map(row => row.hadith_number),
  ["1", "2"],
  "hidden, orphaned, and duplicate rows must not enter the offline fallback",
);
assert.throws(
  () => normalizeOfflineHadithSnapshot([], []),
  /incomplete/,
  "an empty snapshot must fail closed",
);

let reads = 0;
const loadCached = createOfflineHadithSnapshotLoader(async () => {
  reads += 1;
  return snapshot;
});
const [first, second] = await Promise.all([loadCached(), loadCached()]);
assert.equal(first, second, "concurrent calls must share one validated offline snapshot");
assert.equal(reads, 1, "the large local corpus must be read and normalized once per process");

const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
assert.match(service, /if \(dbBooks === null\)\s*\{\s*const offline = await getOfflineHadithBookPage/,
  "a failed database lookup must use the local published snapshot before the external provider");
// The snapshot keys a row by Number(hadith_number), so it can answer a numeric number and cannot
// answer a lettered one (969b). A lettered number therefore skips the snapshot instead of being
// served the row its integer part happens to name - which is the wrong-hadith defect this whole
// change exists to stop.
assert.match(service, /if \(dbBooks === null && numeric !== null\)\s*\{\s*const offline = await getOfflineHadithByNumber\(book, numeric\)/,
  "a failed single-hadith lookup must use the local published snapshot, for a number the snapshot can address");
assert.match(service, /const offlineMatches = await searchOfflineHadith\(q\)/,
  "hadith search must use the local corpus after an actual backend failure");
assert.match(service, /if \(!shouldFallbackToExternalHadith\(dbHadiths\)\)[\s\S]*?dbHadiths\.map\(mapDbHadith\)/,
  "a successful empty published-only database search must remain authoritative");
// Not the filename. The pack's file layout is the manifest's business, and asserting a path here is
// how this test kept passing while the reader asked for a file the split pack had stopped writing.
// What must hold is that the service asks the manifest, through the asset helper that works on the
// Worker, and lets planHadithHydration decide the shape.
assert.match(service, /readPublicJson<unknown>\("offline-content\/v1\/manifest\.json"\)/,
  "the fallback must ask the pack manifest which hadith datasets exist, not name a file");
assert.match(service, /planHadithHydration\(/,
  "the fallback must decide legacy-versus-per-book with the same module the client pack uses");
assert.doesNotMatch(service, /offline-content\/v1\/hadith\.json/,
  "the fallback must not name the retired monolith; the manifest says what the pack carries");

console.log("Published offline hadith snapshot contract passed.");
