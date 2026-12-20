import pg from "pg";

/**
 * The second probe: a Worker that authenticates to the pooler and runs real queries.
 *
 * The first probe proved the TCP path and that a Postgres-speaking server answers an SSLRequest.
 * That is not the same as a data path: a connection that authenticates but cannot query is exactly
 * the gap that has bitten everything else tonight. This one connects with the credential, runs the
 * two shapes the admin actually makes - a count, and a filtered, ordered, limited row read - and
 * returns the rows.
 *
 * node-postgres over cloudflare:sockets, not Hyperdrive: a throwaway probe wants the fewest moving
 * parts, and Hyperdrive needs a config pointing at the database before anything can be tested. The
 * production decision is the other way round - Hyperdrive is the supported pooling path for a Worker
 * and it is what the admin should use if this answers.
 *
 * The first version of this file imported `postgres`, which was not a dependency, so the run died at
 * "Could not resolve postgres" and measured nothing. pg is a dependency now (8.13.1), and it is the
 * driver the queue lane already uses, so the probe asks the question with the same client the
 * production path would use.
 *
 * The pooler is in transaction mode, so every statement here is a simple text query with no
 * parameters: no named prepared statements, nothing that needs a session to survive between queries.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/query") return new Response("not found", { status: 404 });
    const connection = env.SUPABASE_DB_URL;
    if (!connection) return Response.json({ ok: false, error: "SUPABASE_DB_URL is not set on the Worker" }, { status: 500 });

    const started = Date.now();
    let client;
    try {
      client = new pg.Client({
        connectionString: connection,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 15000,
        statement_timeout: 15000,
        query_timeout: 15000,
      });
      await client.connect();
      const connectedMs = Date.now() - started;
      const count = await client.query("select count(*)::int as n from public.video_generation_requests");
      const hashed = await client.query("select count(*)::int as n from public.video_generation_requests where film_hash is not null");
      const recent = await client.query(
        "select id, title, status from public.video_generation_requests order by created_at desc limit 3",
      );
      return Response.json({
        ok: true,
        connectedMs,
        ms: Date.now() - started,
        count: count.rows[0]?.n ?? null,
        hashed: hashed.rows[0]?.n ?? null,
        rows: recent.rows.map((row) => ({ id: row.id, title: row.title, status: row.status })),
      });
    } catch (error) {
      const code = error && (error.code || error.errno) ? String(error.code || error.errno) : null;
      return Response.json({
        ok: false,
        ms: Date.now() - started,
        code,
        error: String(error && error.message ? error.message : error).slice(0, 400),
      }, { status: 500 });
    } finally {
      try { await client?.end(); } catch { /* the probe is over either way */ }
    }
  },
};
