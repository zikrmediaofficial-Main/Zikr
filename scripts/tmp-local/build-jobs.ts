/**
 * Build the render job list for the sixteen private adhkar videos.
 *
 * Card text comes from the repo's own source records, never retyped here:
 *  - corpus-backed curated entries are resolved with resolveAdhkarEntry (the same call the seeder makes)
 *  - an entry that carries its own text keeps it
 *  - the five topic entries have no single dhikr; each is filled from the corpus items its own
 *    title and reference name, and every one of those is flagged in the report
 */
import { readFileSync, writeFileSync } from "node:fs";
import { CURATED_ADHKAR_SOURCES, resolveAdhkarEntry } from "../../src/features/videos/data/curated-content";

type VideoRow = {
  youtube_id: string;
  title: string;
  id: string;
  metadata: Record<string, any> | null;
};

const videos: VideoRow[] = JSON.parse(readFileSync("/tmp/videos16.json", "utf8"));

const bySourceUrl = new Map<string, any>();
for (const entry of CURATED_ADHKAR_SOURCES) {
  bySourceUrl.set(String(entry.sourceUrl), entry);
}


const jobs: any[] = [];
const skipped: any[] = [];
const provenance: any[] = [];

for (const video of videos) {
  const meta = video.metadata ?? {};
  const spec = meta.videoSpec ?? {};
  const sourceUrl = String(meta.sourceUrl ?? "");
  const entry = bySourceUrl.get(sourceUrl);
  const asset = String(spec.template ?? meta.scene ?? "calm");
  const seed = String(spec.requestId ?? video.id);

  if (!entry) {
    skipped.push({ yt: video.youtube_id, title: video.title, reason: "no curated source record matches " + sourceUrl });
    continue;
  }

  let text = "";
  let label = "";
  let note = "corpus-backed entry resolved with resolveAdhkarEntry";

  // The six entries that used to be editorial topics are no longer a separate list: each now carries
  // its own dhikr verbatim from its reference, in CURATED_ADHKAR_SOURCES, which is where this driver
  // reads every card's text from. The fill table that composed their text out of corpus items was
  // retired with them, so there is one path here, not two.
  if (entry.corpus) {
    const resolved = resolveAdhkarEntry(entry);
    text = resolved.text;
    label = resolved.sourceLabel;
  } else {
    text = entry.text;
    label = entry.sourceLabel;
    note = "entry carries its own text";
  }

  jobs.push({
    yt: video.youtube_id,
    title: video.title,
    text,
    sourceLabel: label,
    asset,
    seed,
    outDir: "/tmp/renders",
  });
  provenance.push({
    yt: video.youtube_id,
    title: video.title,
    sourceUrl,
    sourceId: entry.id,
    text,
    label,
    asset,
    seed,
    note,
  });
}

writeFileSync("/tmp/jobs-all.json", JSON.stringify(jobs, null, 1));
writeFileSync("/tmp/provenance.json", JSON.stringify({ jobs: provenance, skipped }, null, 1));
console.log(JSON.stringify({ jobs: jobs.length, skipped }, null, 1));
