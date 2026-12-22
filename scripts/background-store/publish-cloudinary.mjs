#!/usr/bin/env node
/**
 * Put the store's own-rendered scenes on Cloudinary and write the public ids back into the catalogue.
 *
 * Cloudinary is the store the owner asked for, so every scene has to exist there and not only as a file
 * in this repository. The upload is signed with CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY /
 * CLOUDINARY_API_SECRET and the public id is the scene id, so the file can be found from the id alone.
 *
 * The repo copy is not a duplicate for its own sake: the render reads it, so a render does not depend on
 * a network fetch or on an account staying open. Cloudinary is the delivery copy - the one the admin page
 * and any external consumer will read.
 *
 * TODAY NOTHING READS THAT DELIVERY COPY. 176 of 185 plates carry `cloudinary: null`, and that is a
 * deliberate hold rather than an unfinished job: the store was asked for on Cloudinary and on the site at
 * 21:20, the site half is satisfied by the repo, and the Cloudinary half is not - because the project has
 * since moved films off Cloudinary to the release as the credits ran out. Publishing 176 plates would spend
 * credits against that newer decision. The field stays null until something consumes it.
 *
 * Usage:
 *   CLOUDINARY_* set, then: node scripts/background-store/publish-cloudinary.mjs [--only <scene-id>] [--dry-run]
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const MANIFEST = path.join(ROOT, "scripts/background-store/quran-scenes.json");
const DEFAULT_FOLDER = "background-store/quran";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const dryRun = args.includes("--dry-run");
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
// A shelf published from a scene table (adhkar onward) names its own table and its own scratch
// directory; the quran shelf still publishes from its manifest and its committed files.
const tablePath = arg("--table", "");
const sourceDir = arg("--dir", "");
const FOLDER = arg("--folder", DEFAULT_FOLDER);

const cloud = process.env.CLOUDINARY_CLOUD_NAME;
const key = process.env.CLOUDINARY_API_KEY;
const secret = process.env.CLOUDINARY_API_SECRET;
if (!dryRun && (!cloud || !key || !secret)) {
  console.error("publish-cloudinary: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required");
  process.exit(1);
}

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const table = tablePath
  ? JSON.parse(readFileSync(path.join(ROOT, tablePath), "utf8")).scenes.map((scene) => ({ ...scene, repoPath: path.join(sourceDir, scene.id + ".mp4") }))
  : JSON.parse(readFileSync(MANIFEST, "utf8")).scenes;

function signature(params) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + secret).digest("hex");
}

async function upload(file, publicId) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder: FOLDER, public_id: publicId, timestamp, overwrite: "true", invalidate: "true" };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, String(v));
  form.set("api_key", key);
  form.set("signature", signature(params));
  form.set("file", new Blob([readFileSync(file)], { type: "video/mp4" }), path.basename(file));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, { method: "POST", body: form });
  const body = await response.json();
  if (!response.ok) throw new Error(`upload failed for ${publicId}: ${response.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

let uploaded = 0;
for (const scene of table) {
  if (scene.refusal) continue;
  if (only && scene.id !== only) continue;
  const entry = catalogue.clips.find((c) => c.id === scene.id);
  if (!entry) {
    console.log(`skip ${scene.id}: not in the catalogue yet`);
    continue;
  }
  if (entry.storage?.cloudinary?.publicId && !only) {
    console.log(`have ${scene.id}: ${entry.storage.cloudinary.publicId}`);
    continue;
  }
  if (dryRun) {
    console.log(`would upload ${scene.repoPath} -> ${FOLDER}/${scene.id}`);
    continue;
  }
  const body = await upload(path.isAbsolute(scene.repoPath) ? scene.repoPath : path.join(ROOT, scene.repoPath), scene.id);
  entry.storage = entry.storage ?? {};
  entry.storage.cloudinary = { publicId: body.public_id, delivery: "upload", url: body.secure_url, bytes: body.bytes, format: body.format };
  scene.cloudinary = { publicId: body.public_id, url: body.secure_url };
  uploaded += 1;
  console.log(`up  ${scene.id} -> ${body.public_id} (${Math.round((body.bytes ?? 0) / 1024)}kB) ${body.secure_url}`);
}

if (!dryRun) {
  writeFileSync(CATALOGUE, JSON.stringify(catalogue, null, 2) + "\n");
  if (!tablePath) writeFileSync(MANIFEST, JSON.stringify({ version: 1, topic: "quran", scenes: table }, null, 2) + "\n");
}
console.log(`published ${uploaded} scene(s) to ${FOLDER}`);
