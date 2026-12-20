/**
 * The translator is the whole risk of the D1 move: a filter that is dropped or misread does not
 * fail, it touches the wrong row, and a wrong row in this queue is a film published twice.
 *
 * These cases are taken from the query strings the factory actually sends, not invented.
 */
import { describe, expect, it } from 'vitest';
import { buildSelect, parsePath, term } from '../../src/lib/queue-gateway/postgrest';

describe('postgrest -> sqlite', () => {
  it('reads the claim filter the publisher sends', () => {
    const query = parsePath('/rest/v1/social_publish_queue?id=eq.abc&status=eq.queued&updated_at=eq.2026-12-20T02:00:00.000Z');
    expect(query.where.sql).toBe('"id" = ? AND "status" = ? AND "updated_at" = ?');
    expect(query.where.params).toEqual(['abc', 'queued', '2026-12-20T02:00:00.000Z']);
  });

  it('reads the due-window or() the candidate scan sends', () => {
    const query = parsePath('/rest/v1/social_publish_queue?status=in.(queued,partial)&or=(scheduled_at.is.null,scheduled_at.lte.2026-12-20T03:00:00.000Z)');
    expect(query.where.sql).toContain('"status" IN (?,?)');
    expect(query.where.sql).toContain('("scheduled_at" IS NULL OR "scheduled_at" <= ?)');
  });

  it('reads a json path filter', () => {
    const query = parsePath('/rest/v1/videos?metadata->>videoGenerationRequestId=eq.3e4b&published=eq.true');
    expect(query.where.sql).toBe(`json_extract("metadata", '$.videoGenerationRequestId') = ? AND "published" = 1`);
  });

  it('reads array containment', () => {
    const filter = term('target_platforms', 'cs.{youtube}');
    expect(filter.sql).toBe('EXISTS (SELECT 1 FROM json_each("target_platforms") WHERE json_each.value = ?)');
    expect(filter.params).toEqual(['youtube']);
  });

  it('keeps order, limit and offset', () => {
    const query = parsePath('/rest/v1/video_generation_requests?status=eq.pending&order=created_at.asc&limit=5&offset=10');
    const { sql } = buildSelect(query);
    expect(sql).toContain('ORDER BY "created_at" ASC');
    expect(sql).toContain('LIMIT 5');
    expect(sql).toContain('OFFSET 10');
  });

  it('refuses an operator it does not implement instead of ignoring it', () => {
    expect(() => term('status', 'like.queued%')).toThrow(/Unsupported operator/);
  });
});
