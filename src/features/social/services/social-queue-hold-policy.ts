/**
 * The decision half of holding a queued social publish row.
 *
 * `scripts/jobs/hold-queue-row.ts` is the writer: it reads rows, prints what it sees, and PATCHes one.
 * This file is everything that decides, so the decision can be tested against values instead of
 * against a live queue - the same split as video-queue-backfill-policy.ts, and for the same reason:
 * the rule that stops a hold landing on a row somebody else is publishing is the whole safety
 * property, and it should be provable without a database.
 *
 * The case that produced it: queue row bc1732c1, film hash 3d3601bf..., queued for 06:30 on
 * 2026-12-31, where the same hash had already been published on 23 December under the same title.
 * There was no way to stop it - no cancelled status, no job, no workflow, no admin control - only an
 * UPDATE with the service key in someone's hand.
 */

/** The statuses that mean a film is already out, or on its way out, on some platform. */
export const LIVE_STATUSES = ["published", "processing", "partial"] as const;

export type HoldableRow = { status: string | null; updated_at: string | null };

/**
 * Whether this row may be held, or the reason it may not.
 *
 * A row that is not `queued` belongs to something else - a publisher mid-publish, a row already out,
 * a row already retired - and a hold that overwrites it is worse than no hold. A row with no
 * `updated_at` cannot be versioned, so the write could land on a row that changed between the read
 * and the write, which is the same failure one step later.
 */
export function holdRefusal(row: HoldableRow): string | null {
  if (row.status !== "queued") return `status is ${row.status ?? "null"}, not queued`;
  if (!row.updated_at) return "no updated_at to version the write against";
  return null;
}

export type HoldMessageInput = {
  filmHash: string | null;
  twins: Array<{ id: string; status: string | null; published_at: string | null; target_platforms: string[] | null; title: string | null }>;
  reason: string;
};

function describePlatforms(platforms: string[] | null | undefined): string {
  return (platforms ?? []).join(", ") || "no platform recorded";
}

/**
 * What the row's error_message says after a hold.
 *
 * It names the film hash and the row that published the same film first, because the next person to
 * read this row needs to see why it is retired rather than infer it from a status. A hold with no
 * explanation is indistinguishable from a row that broke.
 */
export function holdMessage(input: HoldMessageInput): string {
  const twin = input.twins[0];
  const parts = [
    "Held by owner instruction: this row was not published.",
    input.filmHash ? `Film hash ${input.filmHash}.` : "This row's request carries no film hash.",
  ];
  if (twin) {
    parts.push(
      `The same film is already live as queue row ${twin.id}` +
        (twin.published_at ? ` (published ${twin.published_at})` : "") +
        ` on ${describePlatforms(twin.target_platforms)}` +
        (twin.title ? `, «${twin.title}»` : "") +
        ".",
    );
  }
  if (input.reason) parts.push(input.reason);
  return parts.join(" ");
}

export type HoldArgs = { ids: string[]; apply: boolean; reason: string; confirmation: string };

/**
 * The arguments, and the exact confirmation an apply needs.
 *
 * The workflow checks the confirmation too. Both check it: a script that trusts its caller is one
 * dispatch away from writing without it, and this is the only script whose whole job is to write.
 */
export function parseHoldArgs(argv: string[], projectRef: string): HoldArgs {
  const ids: string[] = [];
  let apply = false;
  let reason = "";
  let confirmation = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    else if (arg === "--reason") reason = String(argv[++i] ?? "").trim();
    else if (arg === "--confirmation") confirmation = String(argv[++i] ?? "").trim();
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error("Pass --ids with one or more social_publish_queue ids.");
  for (const id of unique) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a queue row id: ${id}`);
    }
  }
  if (apply) {
    const expected = `HOLD_SOCIAL_QUEUE ${unique.length} ${projectRef}`;
    if (confirmation !== expected) {
      throw new Error(`Refusing to write without the exact confirmation. Type: ${expected}`);
    }
  }
  return { ids: unique, apply, reason, confirmation };
}
