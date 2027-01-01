/**
 * Record a handmade film's three hashes from its own master, so the publish gate can build a fingerprint.
 *
 * Usage:
 *   tsx scripts/jobs/record-manual-film-identity.ts --ids <request-uuid>[,<uuid>...]
 *   tsx scripts/jobs/record-manual-film-identity.ts --ids <uuid> --apply --confirmation "RECORD_FILM_IDENTITY 1 ntflviervzcsrxndbpuk"
 *
 * Without --apply it prints, per id, the row, the digest of its master, the three values the writer
 * would record and whether the row already agrees with them. An apply that wrote nothing exits non-zero.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";
import {
  channelPublicationEvidence,
  identityPatch,
  identityRefusal,
  parseRecordIdentityArgs,
  recordFilmIdentity,
  sha256OfUrl,
  storedIdentityState,
  type IdentityRequestRow,
} from "../../src/features/videos/services/film-identity-record";

const PROJECT_REF = "ntflviervzcsrxndbpuk";

async function loadRequest(id: string): Promise<IdentityRequestRow | null> {
  const rows = await supabaseServerAdminRequest<IdentityRequestRow[]>(
    `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}` +
      "&select=id,status,category,video_url,source_hash,content_hash,template_version,content,updated_at&limit=1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function main() {
  const { ids, apply, confirmation, acceptReplacedMaster } = parseRecordIdentityArgs(process.argv.slice(2), PROJECT_REF);
  await installQueueBackend("[record-manual-film-identity]");
  if (apply) console.log(`mode=apply ids=${ids.length} confirmation=${confirmation}`);

  const now = new Date();
  let written = 0;
  const refused: Array<{ id: string; reason: string }> = [];

  for (const id of ids) {
    const row = await loadRequest(id);
    const refusal = identityRefusal(row);
    if (!row || refusal) {
      refused.push({ id, reason: refusal ?? "no such row" });
      console.log(`${id}: refused: ${refusal ?? "no such row"}`);
      continue;
    }
    const content = row.content && typeof row.content === "object" && !Array.isArray(row.content)
      ? (row.content as Record<string, unknown>)
      : {};
    console.log(
      `${id}: status=${row.status} category=${row.category} master=${row.video_url}` +
        ` stored(source=${row.source_hash ? "yes" : "none"} content=${row.content_hash ? "yes" : "none"} film=${typeof content.filmSha256 === "string" ? "yes" : "none"})`,
    );

    let fileSha256: string;
    try {
      fileSha256 = await sha256OfUrl(String(row.video_url));
    } catch (error) {
      const reason = `the master could not be read: ${error instanceof Error ? error.message : String(error)}`;
      refused.push({ id, reason });
      console.log(`  refused: ${reason}`);
      continue;
    }
    const computed = recordFilmIdentity({ category: String(row.category), content, fileSha256 });
    if (!computed) {
      refused.push({ id, reason: "the file digest is not a sha256" });
      console.log("  refused: the file digest is not a sha256");
      continue;
    }
    console.log(`  filmSha256:  ${computed.filmSha256}`);
    console.log(`  source_hash: ${computed.sourceHash}`);
    console.log(`  content_hash:${computed.contentHash}`);

    // The one approval a hand-placed film can actually carry: the moment it went out on its channel.
    // Printed, never written: whether it satisfies the gate is the gate's decision, not this job's.
    try {
      const catalog = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." + encodeURIComponent(id) + "&select=id&limit=1",
      );
      const catalogId = catalog?.[0]?.id;
      const social = catalogId
        ? await supabaseServerAdminRequest<Array<{ id: string; status: string | null; target_platforms: string[] | null; published_at: string | null }>>(
            "/rest/v1/social_publish_queue?content_id=eq." + encodeURIComponent(catalogId) +
              "&select=id,status,target_platforms,published_at&order=published_at.desc&limit=10",
          )
        : [];
      const publication = channelPublicationEvidence(social ?? []);
      console.log(
        publication
          ? `  channel publication: ${publication.platforms.join(", ")} at ${publication.publishedAt} (queue row ${publication.rowId})`
          : "  channel publication: none recorded",
      );
    } catch (error) {
      console.log(`  channel publication: could not be read (${error instanceof Error ? error.message : String(error)})`);
    }

    const state = storedIdentityState(row, computed);
    if (state === "agree") {
      console.log("  already recorded and agreeing with the file; nothing to write");
      continue;
    }
    if (state === "disagree" && !acceptReplacedMaster) {
      const reason = "the row already stores hashes this file does not produce; a disagreement is a finding, not a value to overwrite (pass --accept-replaced-master to record the file's own digest instead)";
      refused.push({ id, reason });
      console.log(`  refused: ${reason}`);
      continue;
    }
    if (state === "disagree") {
      console.log(
        `  the stored identity disagrees with this file: stored source=${String(row.source_hash ?? "none")} content=${String(row.content_hash ?? "none")} film=${String(content.filmSha256 ?? "none")}` +
          " - recording the file's own digest because --accept-replaced-master was given",
      );
    }
    if (!apply) {
      console.log("  would record the three values above");
      continue;
    }

    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(id)}` +
        `&status=eq.completed&video_url=eq.${encodeURIComponent(String(row.video_url))}` +
        `&updated_at=eq.${encodeURIComponent(String(row.updated_at ?? ""))}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ ...identityPatch(row, computed), updated_at: buildNextRowVersionUpdatedAt(row.updated_at ?? null, now) }),
      },
    );
    if (!updated?.[0]?.id) {
      refused.push({ id, reason: "the row changed before the write; nothing recorded" });
      console.log("  refused: the row changed before the write; nothing recorded");
      continue;
    }
    written += 1;
    console.log("  recorded; the publish gate can build a fingerprint for this film now");
  }

  for (const item of refused) console.log(`refused ${item.id}: ${item.reason}`);
  console.log(`${apply ? "recorded" : "would record"} ${apply ? written : ids.length - refused.length}; refused ${refused.length}`);
  if (apply && written === 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
