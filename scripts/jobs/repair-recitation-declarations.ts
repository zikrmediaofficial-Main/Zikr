/**
 * Writes the recitation declaration an existing film row never made, so the publish gate can refuse an
 * undeclared row without stalling the rows that are live today.
 *
 * Dry run by default; `--apply` writes. The census it prints is the point of the dry run: how many rows it
 * would declare, how many it cannot resolve to a registered source, and the identifiers of those, so the
 * first refusal after the gate tightens is a number somebody has already seen rather than a surprise in a
 * dispatch log.
 *
 * The declaration is written onto the generation request (`video_generation_requests.content`), because that
 * is where the creation-time trigger and the publish gate both read it. Every write records
 * `recitationDeclarationDerivedFrom` and `recitationDeclarationDerivedAt`, so the row says how the
 * declaration was established instead of pretending a person typed it.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { isFilmContentType } from "../../src/features/videos/services/recitation-approval";
import { repairDeclarationForRow } from "../../src/features/videos/services/recitation-declaration-repair";

type QueueRow = {
  id: string;
  content_type: string | null;
  content_id: string | null;
  metadata: Record<string, unknown> | null;
  video_url: string | null;
};

type RequestRow = { id: string; content: Record<string, unknown> | null };

type Census = {
  dryRun: boolean;
  queueRowsScanned: number;
  filmRows: number;
  alreadyDeclared: number;
  declaresNoRecitation: number;
  wouldWrite: number;
  written: number;
  /** Rows the repair could not declare, with the reason. These stay undeclared and will be refused. */
  unresolved: Array<{ queueRow: string; request: string | null; code: string; reason: string }>;
  /** The unresolved set grouped by why, so a rights gap and a classification gap cannot be confused. */
  unresolvedByReason: Record<string, number>;
  failed: Array<{ queueRow: string; reason: string }>;
};

async function main() {
  const apply = process.argv.includes("--apply");
  const now = new Date().toISOString();
  const census: Census = {
    dryRun: !apply,
    queueRowsScanned: 0,
    filmRows: 0,
    alreadyDeclared: 0,
    declaresNoRecitation: 0,
    wouldWrite: 0,
    written: 0,
    unresolved: [],
    unresolvedByReason: {},
    failed: [],
  };

  const rows = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?select=id,content_type,content_id,metadata,video_url&limit=1000",
  );
  census.queueRowsScanned = rows.length;
  const films = rows.filter((row) => isFilmContentType(row.content_type));
  census.filmRows = films.length;

  const requestIds = [
    ...new Set(films.map((row) => row.content_id).filter((id): id is string => typeof id === "string" && id.length > 0)),
  ];
  const requests = new Map<string, Record<string, unknown> | null>();
  for (let index = 0; index < requestIds.length; index += 100) {
    const chunk = requestIds.slice(index, index + 100);
    const found = await supabaseServerAdminRequest<RequestRow[]>(
      "/rest/v1/video_generation_requests?select=id,content&id=in.(" + chunk.map(encodeURIComponent).join(",") + ")",
    );
    for (const row of found) requests.set(row.id, row.content ?? null);
  }

  for (const film of films) {
    const requestId = typeof film.content_id === "string" && film.content_id.length > 0 ? film.content_id : null;
    const content = requestId ? requests.get(requestId) ?? null : null;
    const verdict = repairDeclarationForRow({ content, metadata: film.metadata, now });
    if (verdict.kind === "already-declared") {
      census.alreadyDeclared += 1;
      continue;
    }
    if (verdict.kind === "declares-no-recitation") {
      census.declaresNoRecitation += 1;
      continue;
    }
    if (verdict.kind === "unresolved") {
      census.unresolved.push({ queueRow: film.id, request: requestId, code: verdict.code, reason: verdict.reason });
      census.unresolvedByReason[verdict.code] = (census.unresolvedByReason[verdict.code] ?? 0) + 1;
      continue;
    }
    if (!requestId) {
      census.unresolved.push({
        queueRow: film.id,
        request: null,
        code: "no-request",
        reason: "the queue row has no generation request, so there is no row to declare on",
      });
      census.unresolvedByReason["no-request"] = (census.unresolvedByReason["no-request"] ?? 0) + 1;
      continue;
    }
    census.wouldWrite += 1;
    if (!apply) continue;
    try {
      await supabaseServerAdminRequest("/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(requestId), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ content: { ...(content ?? {}), ...verdict.declaration } }),
      });
      census.written += 1;
    } catch (error) {
      census.failed.push({ queueRow: film.id, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  console.log(JSON.stringify(census, null, 2));
  if (census.unresolved.length > 0) {
    console.log("UNRESOLVED_ROWS_STAY_UNDECLARED_AND_WILL_BE_REFUSED " + census.unresolved.length);
  }
}

await main();
