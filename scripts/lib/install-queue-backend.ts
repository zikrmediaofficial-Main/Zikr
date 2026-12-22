/**
 * Point the queue at Postgres, when the run asks for it.
 *
 * The driver is imported here rather than inside the queue client, because the queue client is in
 * the Next server bundle and OpenNext compiles that bundle for Cloudflare: a dynamic import there
 * left an unresolvable relative specifier in a chunk and failed the deploy build, and a static one
 * would put `pg` into the Worker. This module only ever runs under Node, so the import is safe and
 * the Worker never sees it.
 *
 * WHY THIS IS A SHARED MODULE AND NOT A COPY PER SCRIPT. `supabaseServerAdminRequest` routes on
 * QUEUE_BACKEND, and the Postgres branch needs a driver registered by whoever runs it. A script
 * that sets the flag without registering the driver throws, which is loud and fine. A script that
 * registers nothing takes the Supabase path - and on 2026-12-22 that path answered 402
 * exceed_egress_quota to every call, so the publish stall guard failed its own run every hour with
 * "could not read the publish queue" while slots came due. The guard did not need a new queue
 * reader. It needed the line the publisher already had, and one place for that line means the next
 * runner gets it by calling this rather than by remembering to.
 */
import { queueStoreMode, registerQueueBackend } from "../../src/lib/queue-d1/client";

export async function installQueueBackend(logPrefix = "[queue]"): Promise<void> {
  if (queueStoreMode() !== "postgres") return;
  const { pgRequest, pgExactCount } = await import("../../src/lib/queue-pg/client");
  registerQueueBackend({ request: pgRequest, exactCount: pgExactCount });
  console.log(logPrefix + " Queue backend: postgres (direct connection, registered by the runner).");
}
