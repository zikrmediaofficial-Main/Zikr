// Site search must see the films.
//
// On 23 December the library published 120 films and /api/search could not return one of them:
// public.search_public_content, the function behind the route, unions ten content types and had no
// branch over public.videos. A visitor searching a film's name was told the local copy covers the
// Quran and the articles only, which was true about the fallback and silent about the gap.
//
// These assertions are about the shape that cannot drift silently: the NEWEST definition of the
// function is the one that runs, so a later migration that replaces the body without the films
// branch is a regression even though every older file still contains one.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const DIR = "supabase/migrations";
const files = readdirSync(DIR).filter((name) => name.endsWith(".sql")).sort();
const defining = files.filter((name) =>
  /create or replace function public\.search_public_content/i.test(readFileSync(join(DIR, name), "utf8")),
);

test("the newest definition of search_public_content reads the films table", () => {
  assert.ok(defining.length > 0, "no migration defines search_public_content");
  const newest = defining[defining.length - 1];
  const sql = readFileSync(join(DIR, newest), "utf8");
  assert.match(sql, /from public\.videos v\b/i, `${newest} replaces the function without a films branch`);
  assert.match(sql, /v\.searchable_normalized @@ q\.query/, `${newest} must match the films column`);
});

test("the films branch carries the public listing's own visibility rules", () => {
  const newest = defining[defining.length - 1];
  const sql = readFileSync(join(DIR, newest), "utf8");
  const branch = sql.slice(sql.search(/from public\.videos v\b/i));
  assert.match(branch, /v\.published is true/i, "an unpublished film must not be searchable");
  assert.match(branch, /audience/, "the general-audience rule the listing applies must apply here");
  assert.match(branch, /siteHidden/, "a film hidden from the site must not arrive through search");
});

test("the column the films branch matches exists, with an index behind it", () => {
  const newest = defining[defining.length - 1];
  const sql = readFileSync(join(DIR, newest), "utf8");
  assert.match(
    sql,
    /alter table public\.videos\s+add column if not exists searchable_normalized tsvector generated always as/i,
    "public.videos must carry the same normalised search column as every other searchable table",
  );
  assert.match(
    sql,
    /create index concurrently if not exists videos_searchable_normalized_idx\s+on public\.videos using gin \(searchable_normalized\)/i,
    "an unindexed match is the 9-second search this function was fixed for",
  );
});

test("the function's own comment states that films are in the corpus", () => {
  const newest = defining[defining.length - 1];
  const sql = readFileSync(join(DIR, newest), "utf8");
  assert.match(sql, /comment on function public\.search_public_content/i);
  assert.match(sql, /films/i);
});
