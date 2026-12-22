// The request path reads a row, not a file, and never the network.
//
// On 22 December a visitor got Cloudflare 1102 on /hadith/abudawud/3. The chain was: the Supabase
// gateway answered 402 to every read -> the hadith service treated that as a reason to call an
// external hadith API from inside the request -> and the bundled snapshot it might have used
// instead is 38.5 MB of JSON whose parse alone measured 527 ms of CPU. The fallback was the outage.
//
// So the invariants this file holds, in the order the service must keep them:
//   1. no request path calls an external provider - not on a failure, not for a missing English
//      translation, not ever;
//   2. the D1 mirror is read before the snapshot is parsed, because the mirror is two indexed
//      reads and the snapshot is a 38.5 MB parse;
//   3. when nothing answers, the service says so with a 503 rather than returning a 404 for a
//      hadith that exists, or an empty list that reads as "no such thing".

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
const mirror = readFileSync("src/lib/hadith-mirror-d1.ts", "utf8");

test("no external hadith provider is reachable from the service", () => {
  for (const forbidden of ["ummahapi", "getUmmah", "safeApiFetch", "EXTERNAL_FALLBACK_BUDGET", "HADITH_API_BASE"]) {
    assert.equal(service.includes(forbidden), false, `${forbidden} must not appear in the hadith service`);
  }
  // The policy module that turned "the read returned null" into "call the provider" is gone too.
  assert.equal(service.includes("shouldFallbackToExternalHadith"), false, "the external fallback policy must be gone");
});

test("the mirror is read before the snapshot is parsed, at every fallback site", () => {
  const single = service.slice(
    service.indexOf("async function getHadithByNumberImpl("),
    service.indexOf("/** The one honest failure"),
  );
  const mirrorIndex = single.indexOf("await readMirrorHadith(");
  const snapshotIndex = single.indexOf("await getOfflineHadithByNumber(");
  assert.ok(mirrorIndex > -1, "the single-hadith read must consult the mirror");
  assert.ok(snapshotIndex > mirrorIndex, "the mirror must be read before the snapshot is parsed");

  const bookPage = service.slice(
    service.indexOf("async function getHadithBookImpl("),
    service.indexOf("async function getHadithByNumberImpl("),
  );
  assert.ok(
    bookPage.indexOf("await mirroredBookPage(") > -1 &&
      bookPage.indexOf("await mirroredBookPage(") < bookPage.indexOf("await getOfflineHadithBookPageForFallback("),
    "a book page must read the mirror before the snapshot",
  );

  const books = service.slice(
    service.indexOf("export async function getHadithBooks("),
    service.indexOf("async function getHadithBookImpl("),
  );
  assert.ok(
    books.indexOf("await readMirrorHadithBooks()") > -1 &&
      books.indexOf("await readMirrorHadithBooks()") < books.indexOf("await getOfflineHadithBooks("),
    "the catalogue must read the mirror before the snapshot",
  );
});

test("a closed gateway is a 503, not a 404 and not an empty list", () => {
  assert.match(service, /throw hadithUnavailable\(book\);/);
  assert.match(service, /function hadithUnavailable\(book: string\): ServiceError \{/);
  assert.match(service, /"HADITH_UNAVAILABLE",\s*503,/);
  // The catalogue already failed loudly; keep it that way rather than returning [].
  assert.match(service, /"HADITH_BOOKS_UNAVAILABLE",\s*503,/);
});

test("the mirror reads one row by key and holds the schema the warmer writes", () => {
  assert.match(mirror, /from hadith_mirror_rows where book_slug = \?1 and hadith_number = \?2 limit 1/);
  assert.match(mirror, /from hadith_mirror_books order by slug asc/);
  assert.match(mirror, /create table if not exists hadith_mirror_rows/);
  assert.match(mirror, /primary key \(book_slug, hadith_number\)/);
  // It must never throw into a page: a missing binding or table answers null, like the read cache.
  assert.match(mirror, /if \(!binding\) return null;/);
});

test("the snapshot is still available to the warming job, not to a visitor", () => {
  // The loader is not deleted - it becomes the warmer's input. What must not exist is a request
  // path that parses it without the mirror having been asked first, and the two tests above hold
  // that. This one keeps the loader alive so the warmer has a source.
  const loader = readFileSync("src/features/hadith/services/offline-hadith-loader.ts", "utf8");
  assert.match(loader, /export function createOfflineHadithSnapshotLoader/);
});
