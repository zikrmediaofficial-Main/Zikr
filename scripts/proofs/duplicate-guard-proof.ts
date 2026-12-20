/**
 * Proof 3: the duplicate guard refusing a film that already exists, through the product's own writer.
 *
 * The writer is createVideoRequest: it resolves the film identity, computes film_hash, asks the guard
 * and only then inserts. This calls it with the exact title, description, category and content of a
 * real completed film, so the guard has to recognise its own film and refuse.
 *
 * Nothing is expected to be written. If the writer inserts anyway, that is the finding: the row is
 * deleted immediately, before any worker could claim it, and the script exits non-zero.
 */
import { createVideoGenerationRequest } from "../../src/features/videos/services/video-automation";
import { DuplicateFilmError } from "../../src/features/videos/services/film-duplicate-guard";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { supabaseServerAdminCount } from "../../src/lib/supabase/server";

const SOURCE_ID = process.env.DUPLICATE_SOURCE_ID ?? "";

type SourceRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: string;
  film_hash: string | null;
  content: Record<string, unknown>;
};

async function main() {
  if (!SOURCE_ID) throw new Error("DUPLICATE_SOURCE_ID is not set");
  console.log(`[dup-proof] queue backend: ${process.env.QUEUE_BACKEND ?? "(unset)"}`);

  const rows = await supabaseServerAdminRequest<SourceRow[]>(
    `/rest/v1/video_generation_requests?id=eq.${SOURCE_ID}&select=id,title,description,category,status,film_hash,content`,
  );
  const source = rows?.[0];
  if (!source) throw new Error(`source film ${SOURCE_ID} not found`);
  console.log(`[dup-proof] source film: ${source.id} "${source.title}" category=${source.category} status=${source.status} film_hash=${(source.film_hash ?? "").slice(0, 16)}`);

  const before = await supabaseServerAdminCount("video_generation_requests");
  console.log(`[dup-proof] rows before: ${before}`);

  let createdId: string | null = null;
  let verdict: "refused" | "inserted" = "inserted";
  try {
    const created = await createVideoGenerationRequest({
      title: source.title,
      description: source.description ?? "",
      category: source.category,
      content: source.content,
    });
    createdId = created?.id ?? null;
    console.log(`[dup-proof] WRITER INSERTED A SECOND ROW: ${createdId}`);
  } catch (error) {
    if (error instanceof DuplicateFilmError) {
      verdict = "refused";
      console.log(`[dup-proof] REFUSED: ${error.message}`);
      console.log(`[dup-proof] refused against request ${error.existing.id} "${error.existing.title}" status=${error.existing.status} film_hash=${error.filmHash.slice(0, 16)}`);
    } else {
      throw error;
    }
  }

  if (createdId) {
    // Before anything can claim it. A duplicate film reaching the channel is the exact failure this
    // guard exists to prevent, so the row does not get to wait for a human.
    await supabaseServerAdminRequest(`/rest/v1/video_generation_requests?id=eq.${createdId}`, { method: "DELETE" });
    console.log(`[dup-proof] removed the duplicate row ${createdId} before any worker could claim it`);
  }

  const after = await supabaseServerAdminCount("video_generation_requests");
  console.log(`[dup-proof] rows after: ${after} (before ${before})`);
  console.log(`[dup-proof] verdict: ${verdict}`);
  if (verdict !== "refused") {
    console.error("[dup-proof] FAILED: the writer did not refuse an existing film");
    process.exitCode = 1;
  }
}

await main();
