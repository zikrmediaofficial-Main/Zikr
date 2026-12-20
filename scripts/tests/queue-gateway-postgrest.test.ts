import assert from "node:assert/strict";
import { buildSelect, parsePath, term } from "../../src/lib/queue-gateway/postgrest";

// The translator is the whole risk of the D1 move: a filter that is dropped or misread does not
// fail, it touches the wrong row, and a wrong row in this queue is a film published twice.
//
// Every case below is taken from a query string the factory actually sends, not invented.

// The claim the publisher makes before it touches a provider: id, status and the exact row version
// it read. If this translation loses a term, two runs claim the same row and it publishes twice.
{
  const query = parsePath("/rest/v1/social_publish_queue?id=eq.abc&status=eq.queued&updated_at=eq.2026-12-20T02:00:00.000Z");
  assert.equal(query.where.sql, '"id" = ? AND "status" = ? AND "updated_at" = ?');
  assert.deepEqual(query.where.params, ["abc", "queued", "2026-12-20T02:00:00.000Z"]);
}

// The due-window scan: a row is due when it has no schedule or its schedule has passed.
{
  const query = parsePath("/rest/v1/social_publish_queue?status=in.(queued,partial)&or=(scheduled_at.is.null,scheduled_at.lte.2026-12-20T03:00:00.000Z)");
  assert.ok(query.where.sql.includes('"status" IN (?,?)'), query.where.sql);
  assert.ok(query.where.sql.includes('("scheduled_at" IS NULL OR "scheduled_at" <= ?)'), query.where.sql);
}

// A json path filter, which is how the publisher finds the catalog row for a request.
{
  const query = parsePath("/rest/v1/videos?metadata->>videoGenerationRequestId=eq.3e4b&published=eq.true");
  assert.equal(query.where.sql, `json_extract("metadata", '$.videoGenerationRequestId') = ? AND "published" = ?`);
  assert.deepEqual(query.where.params, ["3e4b", 1]);
}

// Array containment: target_platforms=cs.{youtube} is how the quota and insight sweeps pick rows.
{
  const filter = term("target_platforms", "cs.{youtube}");
  assert.equal(filter.sql, 'EXISTS (SELECT 1 FROM json_each("target_platforms") WHERE json_each.value = ?)');
  assert.deepEqual(filter.params, ["youtube"]);
}

// Order, limit and offset survive, because the queue is drained oldest-first.
{
  const { sql } = buildSelect(parsePath("/rest/v1/video_generation_requests?status=eq.pending&order=created_at.asc&limit=5&offset=10"));
  assert.ok(sql.includes('ORDER BY "created_at" ASC'), sql);
  assert.ok(sql.includes("LIMIT 5"), sql);
  assert.ok(sql.includes("OFFSET 10"), sql);
}

// An operator outside the supported subset must throw, not be ignored: a silently dropped filter is
// the failure this file exists to prevent.
assert.throws(() => term("status", "fts.queued"), /Unsupported operator/);

console.log("queue-gateway-postgrest: OK - the claim, the due window, json paths, arrays, ordering and refusal all translate");

// ---------------------------------------------------------------------------------------------
// The same translator, told the backend is Postgres. This is what makes the swap a dialect rather
// than a second implementation: every case above has to mean the same thing, and the four places
// where SQLite and Postgres differ have to differ correctly.
import { toPostgresParams } from "../../src/lib/queue-gateway/postgrest";

{
  const query = parsePath("/rest/v1/social_publish_queue?id=eq.abc&status=eq.queued", "postgres");
  assert.equal(query.where.sql, '"id" = ? AND "status" = ?');
  assert.deepEqual(query.where.params, ["abc", "queued"]);
  assert.equal(toPostgresParams(query.where.sql), '"id" = $1 AND "status" = $2');
}

{
  const query = parsePath("/rest/v1/videos?metadata->>videoGenerationRequestId=eq.3e4b", "postgres");
  assert.equal(query.where.sql, `("metadata"->>'videoGenerationRequestId') = ?`);
}

{
  const filter = term("target_platforms", "cs.{youtube}", "postgres");
  assert.equal(
    filter.sql,
    "EXISTS (SELECT 1 FROM unnest(\"target_platforms\") AS element WHERE element = ?)",
  );
}

{
  const filter = term("status", "neq.retired", "postgres");
  assert.equal(filter.sql, '"status" IS DISTINCT FROM ?');
}

console.log("queue-gateway-postgrest: Postgres dialect - json paths, containment, null-safe inequality and $n parameters all translate");

// A LIKE filter is a duplicate check in this codebase: "is there already a row for this film's
// automation key prefix". Dropping it would let a second row for the same film through, so it is
// asserted in both dialects, with PostgREST's '*' translated to SQL's '%'.
{
  const filter = term("automation_key", "like.*:20807:*");
  assert.equal(filter.sql, '"automation_key" LIKE ?');
  assert.deepEqual(filter.params, ["%:20807:%"]);
}
{
  const filter = term("content_type", "like.*_video", "postgres");
  assert.equal(filter.sql, '"content_type" LIKE ?');
  assert.deepEqual(filter.params, ["%_video"]);
}
{
  const filter = term("content_type", "not.ilike.*_video", "postgres");
  assert.equal(filter.sql, '"content_type" NOT ILIKE ?');
  assert.deepEqual(filter.params, ["%_video"]);
}
console.log("queue-gateway-postgrest: like/ilike - the duplicate prefix check translates in both dialects");
