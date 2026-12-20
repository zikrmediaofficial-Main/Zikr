/**
 * Backfill film_hash on video_generation_requests.
 *
 * The column arrived with #1425 on the studio writer's path. The factory's own inserts did not set
 * it (a separate fix), and rows written before either change carry no hash at all. The duplicate
 * guard falls back to a null-hash read for those rows, which is a weaker check on exactly the rows
 * the factory generates from.
 *
 * The shape of this run is the safety, not the speed:
 *
 *   - It recomputes with resolveFilmIdentity and filmContentHash, the reader and the hash the writer
 *     uses, from the same fields a row stores. It never re-derives the identity itself: the words are
 *     the first non-empty of textAr, text, script, prompt, narration, and only then the description,
 *     and a backfill that guessed `script` would write a hash that means a different film.
 *   - Dry run by default. It prints how many rows would change, how many already agree, and how many
 *     DISAGREE - a row whose stored hash is not the one the row's own fields produce.
 *   - A disagreement is a finding, not something to overwrite. It is counted and listed, and the run
 *     writes nothing to that row. A backfill that silently corrected a disagreement would destroy the
 *     evidence of whatever produced it.
 *   - Safe to run twice: a row whose hash already agrees is skipped, and every write is filtered to
 *     `film_hash=is.null`, so a row that gained a hash while this ran is left alone.
 *
 * Usage:
 *   node --import tsx scripts/backfill-film-hash.ts                  # dry run
 *   node --import tsx scripts/backfill-film-hash.ts --apply          # write, in batches
 *   node --import tsx scripts/backfill-film-hash.ts --apply --batch=25
 */
import { filmContentHash } from "../src/features/videos/providers/film-content-hash";
import { resolveFilmIdentity } from "../src/features/videos/services/film-identity";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";

const APPLY = process.argv.includes("--apply");
const BATCH = Math.max(1, Number((process.argv.find((arg) => arg.startsWith("--batch=")) ?? "--batch=50").split("=")[1]) || 50);
const PAGE = 200;

type Row = {
  id: string;
  category: string | null;
  description: string | null;
  content: unknown;
  film_hash: string | null;
};

async function readPage(offset: number): Promise<Row[]> {
  const rows = await supabaseServerAdminRequest<Row[]>(
    `/rest/v1/video_generation_requests?select=id,category,description,content,film_hash&order=created_at.asc&limit=${PAGE}&offset=${offset}`,
  );
  return rows ?? [];
}

async function main(): Promise<void> {
  let offset = 0;
  let agree = 0;
  let wouldSet = 0;
  let disagree = 0;
  let applied = 0;
  let batches = 0;
  const disagreements: Array<{ id: string; stored: string; computed: string }> = [];

  for (;;) {
    const rows = await readPage(offset);
    if (!rows.length) break;
    const toSet: Array<{ id: string; hash: string }> = [];

    for (const row of rows) {
      const content = row.content && typeof row.content === "object" && !Array.isArray(row.content)
        ? row.content as Record<string, unknown>
        : {};
      const computed = filmContentHash(resolveFilmIdentity({
        category: String(row.category ?? ""),
        content,
        description: row.description,
      }));
      if (row.film_hash && row.film_hash === computed) {
        agree += 1;
      } else if (!row.film_hash) {
        wouldSet += 1;
        toSet.push({ id: row.id, hash: computed });
      } else {
        disagree += 1;
        disagreements.push({ id: row.id, stored: row.film_hash, computed });
      }
    }

    if (APPLY && toSet.length) {
      for (let index = 0; index < toSet.length; index += BATCH) {
        const slice = toSet.slice(index, index + BATCH);
        for (const item of slice) {
          // Filtered to `film_hash=is.null`: a row that gained a hash between the read and this write
          // is not overwritten, so two runs at once cannot disagree with each other.
          await supabaseServerAdminRequest(
            `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(item.id)}&film_hash=is.null`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
              body: JSON.stringify({ film_hash: item.hash }),
            },
          );
          applied += 1;
        }
        batches += 1;
        console.log(`[backfill-film-hash] batch ${batches}: ${applied} written so far`);
      }
    }

    offset += rows.length;
    if (rows.length < PAGE) break;
  }

  console.log(JSON.stringify({
    mode: APPLY ? "apply" : "dry_run",
    agree,
    wouldSet,
    disagree,
    applied,
    batches,
  }, null, 2));

  if (disagreements.length) {
    console.log("[backfill-film-hash] DISAGREEMENTS - stored hash is not the one the row's own fields produce. Not overwritten:");
    for (const item of disagreements.slice(0, 20)) console.log(`  ${item.id} stored=${item.stored.slice(0, 12)} computed=${item.computed.slice(0, 12)}`);
  }
  if (APPLY && disagree) {
    console.log("[backfill-film-hash] the run wrote the null rows and left every disagreement untouched");
  }
}

main().catch((error) => {
  console.error("[backfill-film-hash] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
