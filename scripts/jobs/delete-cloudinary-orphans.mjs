// MANUAL DELETE of generated Cloudinary videos whose database rows were removed in the owner-approved clean start.
// Every id must be "<video|image>:auto-..." (generated media only), must not appear in ANY remaining row of the
// tables that can reference media (videos, social_publish_queue, video_clip_library, video_templates,
// video_generation_requests), and must exist in Cloudinary. Any violation aborts the whole run before deleting.
// DRY_RUN=true (default) only verifies and prints. Nothing on YouTube/Facebook/Instagram is touched.
import { appendFileSync } from "node:fs";
import { createHash } from "node:crypto";

const raw = [...new Set((process.env.ASSET_IDS ?? "").split(/[\s,]+/).filter(Boolean))];
const confirm = (process.env.CONFIRM ?? "").trim();
const dry = (process.env.DRY_RUN ?? "true") !== "false";
if (raw.length === 0 || raw.length > 150) throw new Error("Provide between 1 and 150 ids.");
if (!dry && confirm !== `DELETE ${raw.length} ASSETS`) throw new Error(`Confirmation must be exactly: DELETE ${raw.length} ASSETS`);
const items = raw.map((value) => {
  const m = /^(video|image):(auto-[A-Za-z0-9_-]{10,200})$/.exec(value);
  if (!m) throw new Error("Invalid id (must be video:auto-... or image:auto-...): " + value);
  return { type: m[1], id: m[2] };
});

const cloud = process.env.CLOUDINARY_CLOUD_NAME, key = process.env.CLOUDINARY_API_KEY, secret = process.env.CLOUDINARY_API_SECRET;
const supaUrl = process.env.SUPABASE_URL.replace(/\/$/, ""), service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!cloud || !key || !secret || !service) throw new Error("Missing Cloudinary or Supabase credentials in the production environment.");

async function readAll(table) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${supaUrl}/rest/v1/${table}?select=*`, {
      headers: { apikey: service, Authorization: "Bearer " + service, Range: `${from}-${from + 999}`, "Range-Unit": "items" },
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(`Could not read ${table}: ${r.status}`);
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
const haystack = JSON.stringify(await Promise.all(
  ["videos", "social_publish_queue", "video_clip_library", "video_templates", "video_generation_requests"].map(readAll),
));

const log = [];
const say = (l) => { console.log(l); log.push(l); };
const referenced = items.filter((it) => haystack.includes(it.id));
if (referenced.length) {
  say(`ABORT: ${referenced.length} id(s) are still referenced by remaining rows; nothing was deleted:`);
  referenced.forEach((it) => say(`- ${it.id}`));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, log.join("\n") + "\n");
  process.exit(1);
}

async function signed(params) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const toSign = Object.entries({ ...params, timestamp }).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
  return { ...params, timestamp, api_key: key, signature: createHash("sha1").update(toSign + secret).digest("hex") };
}
async function exists(it) {
  const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/resources/${it.type}/upload/${encodeURIComponent(it.id)}`, {
    headers: { Authorization: "Basic " + Buffer.from(`${key}:${secret}`).toString("base64") }, signal: AbortSignal.timeout(20000),
  });
  return r.status === 200 ? "present" : r.status === 404 ? "missing" : "error:" + r.status;
}
async function destroy(it) {
  const body = new URLSearchParams(await signed({ public_id: it.id, invalidate: "true" }));
  const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/${it.type}/destroy`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !["ok", "not found"].includes(j.result)) throw new Error(`Cloudinary destroy failed for ${it.id}: ${j.result ?? r.status}`);
  return j.result;
}

const states = [];
for (const it of items) states.push({ ...it, state: await exists(it) });
const errors = states.filter((s) => s.state.startsWith("error"));
if (errors.length) throw new Error("Could not verify " + errors.length + " id(s) in Cloudinary; nothing deleted.");
const present = states.filter((s) => s.state === "present");
say(`${dry ? "DRY RUN" : "DELETE"}: ${items.length} ids, none referenced by remaining rows; ${present.length} present in Cloudinary, ${states.length - present.length} already gone.`);
if (!dry) {
  let ok = 0;
  for (const it of present) { await destroy(it); ok++; say(`- deleted ${it.type}:${it.id}`); }
  say(`Done: ${ok} deleted. Finished ${new Date().toISOString()}`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Cloudinary orphan cleanup\n" + log.join("\n") + "\n");
