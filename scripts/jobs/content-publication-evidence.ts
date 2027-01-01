/**
 * What the record says about a film's publication, read by the catalog row's own id.
 *
 * Read-only: it writes nothing and has no apply mode, because the question is what the record says, not
 * what it should say. See src/features/social/services/publication-evidence.ts for why it reads rows
 * rather than trusting a join.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import {
  describePublicationEvidence,
  type CatalogPublicationRow,
  type SocialPublicationRow,
} from "../../src/features/social/services/publication-evidence";

async function main() {
  const ids = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (ids.length === 0) throw new Error("Pass one or more videos.id values.");
  for (const id of ids) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a videos.id: ${id}`);
    }
  }
  await installQueueBackend("[content-publication-evidence]");
  for (const id of ids) {
    const catalogRows = await supabaseServerAdminRequest<CatalogPublicationRow[]>(
      "/rest/v1/videos?id=eq." + encodeURIComponent(id) +
        "&select=id,published,youtube_id,created_at,updated_at,metadata&limit=1",
    );
    const catalog = catalogRows?.[0] ?? null;
    const social = await supabaseServerAdminRequest<SocialPublicationRow[]>(
      "/rest/v1/social_publish_queue?content_id=eq." + encodeURIComponent(id) +
        "&select=id,status,target_platforms,published_at,video_url&order=created_at.desc&limit=20",
    ).catch(() => [] as SocialPublicationRow[]);
    console.log(`${id}: ${describePublicationEvidence({ catalog, social: social ?? [] })}`);
    for (const row of social ?? []) {
      console.log(`  social row ${row.id}: status=${row.status ?? "null"} platforms=${(row.target_platforms ?? []).join("+") || "none"} published_at=${row.published_at ?? "none"}`);
    }
  }
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
