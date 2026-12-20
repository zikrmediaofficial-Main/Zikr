import assert from "node:assert/strict";
import { filmContentHash } from "../../src/features/videos/providers/film-content-hash";
import { resolveFilmIdentity } from "../../src/features/videos/services/film-identity";
import {
  DuplicateFilmError,
  assertNoDuplicateFilm,
  findDuplicateFilm,
} from "../../src/features/videos/services/film-duplicate-guard";

const words = "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ";

// A film the studio queues today: the words live in `script`, format vertical, no source.
const identity = resolveFilmIdentity({
  category: "adhkar",
  content: { script: words, videoFormat: "vertical" },
  description: "",
});
const filmHash = filmContentHash(identity);

type Row = Record<string, unknown>;

function fakeRequest(rows: { byHash: Row[]; unhashed: Row[] }, seen: string[] = []) {
  return async function request<T>(path: string): Promise<T | null> {
    seen.push(path);
    if (path.includes("film_hash=eq.")) return rows.byHash as unknown as T;
    if (path.includes("film_hash=is.null")) return rows.unhashed as unknown as T;
    return null;
  };
}

// 1. THE GUARD FIRES, and the refusal names the film: request id, title, duration.
{
  const existing = {
    id: "3e4bc391-75ae-46f5-88ab-18221ccd9b53",
    title: "أذكار المساء",
    status: "completed",
    category: "adhkar",
    content: { script: words, videoFormat: "vertical", durationSeconds: 94 },
    render_duration_ms: 94000,
  };
  const request = fakeRequest({ byHash: [existing], unhashed: [] });
  await assert.rejects(
    () => assertNoDuplicateFilm(request as never, filmHash, identity),
    (error: unknown) => {
      assert.ok(error instanceof DuplicateFilmError, "a duplicate must raise DuplicateFilmError");
      assert.equal(error.existing.id, existing.id);
      assert.equal(error.existing.title, "أذكار المساء");
      assert.equal(error.existing.durationSeconds, 94);
      assert.match(error.message, /3e4bc391-75ae-46f5-88ab-18221ccd9b53/);
      assert.match(error.message, /1m 34s/);
      return true;
    },
  );
}

// 2. A FAILED FILM MAY BE QUEUED AGAIN. The guard refuses duplicates, not retries.
{
  const failed = {
    id: "a1cb8b55-0000-0000-0000-000000000000",
    title: "أذكار المساء",
    status: "failed",
    category: "adhkar",
    content: { script: words, videoFormat: "vertical" },
    render_duration_ms: null,
  };
  const request = fakeRequest({ byHash: [failed], unhashed: [] });
  await assertNoDuplicateFilm(request as never, filmHash, identity);
}

// 3. A FAILED ROW DOES NOT HIDE A LIVE ONE. The scan looks past the failure.
{
  const rows = [
    { id: "failed-1", title: "old", status: "failed", category: "adhkar", content: { script: words }, render_duration_ms: null },
    { id: "live-1", title: "live", status: "pending", category: "adhkar", content: { script: words }, render_duration_ms: null },
  ];
  const request = fakeRequest({ byHash: rows, unhashed: [] });
  await assert.rejects(
    () => assertNoDuplicateFilm(request as never, filmHash, identity),
    (error: unknown) => error instanceof DuplicateFilmError && error.existing.id === "live-1",
  );
}

// 4. IT FIRES ON ROWS WRITTEN BEFORE THE BACKFILL - the state the table is in today. No film_hash
//    on the row, so the hash is computed in memory from the same reader the writer uses.
{
  const unbackfilled = {
    id: "pre-backfill-1",
    title: "أذكار المساء",
    status: "published",
    category: "adhkar",
    content: { textAr: `  ${words}  `, videoFormat: "vertical" },
    render_duration_ms: null,
  };
  const request = fakeRequest({ byHash: [], unhashed: [unbackfilled] });
  await assert.rejects(
    () => assertNoDuplicateFilm(request as never, filmHash, identity),
    (error: unknown) => error instanceof DuplicateFilmError && error.existing.id === "pre-backfill-1",
  );
}

// 5. DIFFERENT WORDS ARE NOT A DUPLICATE. The guard must not refuse a legitimate film - a guard
//    that does is worse than the duplicates it prevents.
{
  const other = resolveFilmIdentity({
    category: "adhkar",
    content: { script: words + " أيضًا", videoFormat: "vertical" },
    description: "",
  });
  const request = fakeRequest({ byHash: [], unhashed: [] });
  assert.equal(await findDuplicateFilm(request as never, filmContentHash(other), other), null);
}

// 6. AN UNKNOWN STATUS COUNTS AS LIVE. A guard that fails open is a guard that does not fire.
{
  const odd = {
    id: "odd-1",
    title: "x",
    status: "awaiting_review",
    category: "adhkar",
    content: { script: words },
    render_duration_ms: null,
  };
  const request = fakeRequest({ byHash: [odd], unhashed: [] });
  await assert.rejects(
    () => assertNoDuplicateFilm(request as never, filmHash, identity),
    (error: unknown) => error instanceof DuplicateFilmError,
  );
}

console.log("Film duplicate guard passed: fires on live and pre-backfill rows, names the film, lets a failed retry through.");
