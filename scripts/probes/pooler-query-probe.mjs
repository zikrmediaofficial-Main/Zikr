import postgres from "postgres";

/**
 * The second probe: a Worker that authenticates to the pooler and runs real queries.
 *
 * The first probe proved the TCP path and that a Postgres-speaking server answers an SSLRequest.
 * That is not the same as a data path: a connection that authenticates but cannot query is exactly
 * the gap that has bitten everything else tonight. This one connects with the credential, runs the
 * two shapes the admin actually makes - a count, and a filtered, ordered, limited row read - and
 * returns the rows.
 *
 * postgres.js over cloudflare:sockets, not Hyperdrive: a throwaway probe wants the fewest moving
 * parts, and Hyperdrive needs a config pointing at the database before anything can be tested. The
 * production decision is the other way round - Hyperdrive is the supported pooling path for a Worker
 * and it is what the admin should use if this answers.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/query") return new Response("not found", { status: 404 });
    const connection = env.SUPABASE_DB_URL;
    if (!connection) return Response.json({ ok: false, error: "SUPABASE_DB_URL is not set on the Worker" }, { status: 500 });

    const started = Date.now();
    let sql;
    try {
      sql = postgres(connection, {
        max: 1,
        idle_timeout: 5,
        connect_timeout: 10,
        prepare: false,
        ssl: "require",
      });
      const countRows = await sql`select count(*)::int as n from public.video_generation_requests`;
      const recent = await sql`
        select id, title, status
        from public.video_generation_requests
        order by created_at desc
        limit 3
      `;
      const hashed = await sql`select count(*)::int as n from public.video_generation_requests where film_hash is not null`;
      return Response.json({
        ok: true,
        ms: Date.now() - started,
        count: countRows[0]?.n ?? null,
        hashed: hashed[0]?.n ?? null,
        rows: recent.map(row => ({ id: row.id, title: row.title, status: row.status })),
      });
    } catch (error) {
      return Response.json({
        ok: false,
        ms: Date.now() - started,
        error: String(error && error.message ? error.message : error).slice(0, 400),
      }, { status: 500 });
    } finally {
      try { await sql?.end({ timeout: 1 }); } catch { /* the probe is over either way */ }
    }
  },
};
