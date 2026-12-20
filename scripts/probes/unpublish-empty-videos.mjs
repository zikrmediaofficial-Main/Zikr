#!/usr/bin/env node
/**
 * Unpublish the seven published films that have nothing to play.
 *
 * They are real rows - story-yusuf-patience, general-digital-worship, story-musa-courage,
 * adhkar-morning-evidence, adhkar-after-prayer, general-verify-before-sharing,
 * quran-reflection-al-asr - with published=true and every media field null, no youtube_id and the
 * placeholder thumbnail. The detail page refuses them, both locales answer 404, and a 404 on a
 * published URL is a broken site to every crawler and link checker.
 *
 * Unpublished, not deleted: the rows stay, and each carries the reason in its metadata so the next
 * reader knows why it is off without having to find this script. Nothing else is touched - the
 * filter is the exact slug, and the read-back proves the state rather than trusting the response.
 */
const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const APPLY = process.env.APPLY === "true";

const SLUGS = [
  "story-yusuf-patience",
  "general-digital-worship",
  "story-musa-courage",
  "adhkar-morning-evidence",
  "adhkar-after-prayer",
  "general-verify-before-sharing",
  "quran-reflection-al-asr",
];

if (!SUPABASE_URL || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are both required");
  process.exit(1);
}
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function get(slug) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/videos?select=id,slug,published,metadata&slug=eq.${encodeURIComponent(slug)}`, { headers });
  if (!response.ok) throw new Error(`${slug}: read http ${response.status}`);
  return (await response.json())[0] ?? null;
}

const REASON = "unpublished 2026-12-20: published with no playable media (no youtube_id, no video url in metadata, placeholder thumbnail), so the detail page answered 404 in both locales. Re-publish when the film exists.";

let failures = 0;
for (const slug of SLUGS) {
  const row = await get(slug);
  if (!row) {
    console.log(`${slug}: NOT FOUND - nothing to do`);
    failures += 1;
    continue;
  }
  const metadata = { ...(row.metadata && typeof row.metadata === "object" ? row.metadata : {}), unpublishedReason: REASON };
  if (APPLY) {
    const patch = await fetch(`${SUPABASE_URL}/rest/v1/videos?id=eq.${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ published: false, metadata }),
    });
    if (!patch.ok) {
      console.log(`${slug}: PATCH failed http ${patch.status} ${(await patch.text()).slice(0, 200)}`);
      failures += 1;
      continue;
    }
  }
  const after = await get(slug);
  console.log(JSON.stringify({
    slug,
    applied: APPLY,
    published: after?.published,
    reasonRecorded: Boolean(after?.metadata?.unpublishedReason),
    ok: APPLY ? after?.published === false && Boolean(after?.metadata?.unpublishedReason) : true,
  }));
  if (APPLY && (after?.published !== false || !after?.metadata?.unpublishedReason)) failures += 1;
}
console.log(`[unpublish] ${SLUGS.length - failures} of ${SLUGS.length} in the intended state (apply=${APPLY})`);
if (failures) process.exit(1);
