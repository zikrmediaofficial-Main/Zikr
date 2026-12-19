// Lists Cloudinary assets by public-id prefix. READ ONLY: GET requests only, nothing uploaded,
// deleted or written to any store.
//
// Why this exists: "is this plate in the media store?" was being answered by probing public
// delivery URLs. A 404 from a probe proves nothing, because an asset delivered as authenticated
// 404s on the public URL while sitting in the account. Listing answers the question the probe
// cannot.
//
// Two results are told apart on purpose, because they were confused all night:
//   no matches        the request succeeded and the account holds nothing under that prefix
//   request failed    the listing itself did not answer (bad credentials, 5xx, timeout)
// The second exits non-zero. A failed measurement must never read as an empty result.
//
// It also takes an optional manifest and reports, for every still that manifest names, whether a
// stored public id matches it. The names in a manifest are not necessarily public ids: at least one
// clay plate is stored with a short hash in its name (clay-sets/set-05-desert-valley-e7cbe495.png),
// so a name can be present in the store under a different id.
//
// Env:
//   CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
//   PREFIXES        comma separated, default "clay-sets/,badr-,set-0"; "*" lists the whole account
//   RESOURCE_TYPES  comma separated, default "image,video"
//   DELIVERY_TYPES  comma separated, default "upload,private,authenticated"
//   MANIFEST_PATH   optional; reports name matches against the stored ids
import { readFileSync, appendFileSync } from "node:fs";

const cloud = process.env.CLOUDINARY_CLOUD_NAME;
const key = process.env.CLOUDINARY_API_KEY;
const secret = process.env.CLOUDINARY_API_SECRET;
if (!cloud || !key || !secret) {
  throw new Error("Missing CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.");
}

const list = (name, fallback) =>
  (process.env[name] ?? fallback)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

const prefixes = list("PREFIXES", "clay-sets/,badr-,set-0");
const resourceTypes = list("RESOURCE_TYPES", "image,video");
const deliveryTypes = list("DELIVERY_TYPES", "upload,private,authenticated");

const auth = "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
const lines = [];
const say = (line) => {
  console.log(line);
  lines.push(line);
};

/** Every asset under one prefix, for one resource type and one delivery type. Throws on failure. */
async function listPrefix(resourceType, deliveryType, prefix) {
  const found = [];
  let cursor = "";
  // "*" means the whole account. A prefix is a string match, so "everything" cannot be expressed
  // as a prefix; the parameter is left off instead. Without this, a "gone" claim rests on whichever
  // prefixes somebody happened to choose.
  const wholeAccount = prefix === "*";
  for (let page = 0; page < 200; page += 1) {
    const url = new URL(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/resources/${encodeURIComponent(resourceType)}`,
    );
    if (!wholeAccount) url.searchParams.set("prefix", prefix);
    url.searchParams.set("type", deliveryType);
    url.searchParams.set("max_results", "500");
    if (cursor) url.searchParams.set("next_cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}${detail ? " " + detail.slice(0, 200) : ""}`);
    }
    const body = await response.json();
    if (!Array.isArray(body.resources)) {
      throw new Error("the listing answered without a resources array");
    }
    for (const item of body.resources) {
      found.push({
        publicId: item.public_id,
        folder: item.public_id.includes("/") ? item.public_id.slice(0, item.public_id.lastIndexOf("/") + 1) : "(root)",
        resourceType,
        deliveryType,
        bytes: item.bytes ?? null,
        createdAt: item.created_at ?? null,
        format: item.format ?? null,
      });
    }
    cursor = body.next_cursor ?? "";
    if (!cursor) break;
  }
  return found;
}

const assets = [];
const failures = [];
for (const prefix of prefixes) {
  for (const resourceType of resourceTypes) {
    for (const deliveryType of deliveryTypes) {
      const label = `${prefix === "*" ? "the whole account" : `prefix "${prefix}"`} ${resourceType}/${deliveryType}`;
      try {
        const found = await listPrefix(resourceType, deliveryType, prefix);
        assets.push(...found);
        // A count is printed even when it is zero: "no matches" is a result, and it has to be
        // visible rather than inferred from a missing line.
        say(`${found.length} match${found.length === 1 ? "" : "es"} for ${label} (request succeeded)`);
      } catch (error) {
        failures.push({ prefix, resourceType, deliveryType, message: error instanceof Error ? error.message : String(error) });
        say(`REQUEST FAILED for ${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}

say("");
say(`### Assets (${assets.length})`);
for (const asset of assets) {
  const mb = asset.bytes === null ? "bytes unknown" : `${(asset.bytes / 1048576).toFixed(1)} MiB`;
  say(`- ${asset.publicId} | ${asset.folder} | ${asset.resourceType}/${asset.deliveryType} | ${asset.bytes ?? "?"} bytes (${mb}) | ${asset.createdAt ?? "created_at unknown"}`);
}

const manifestPath = process.env.MANIFEST_PATH?.trim();
if (manifestPath) {
  say("");
  say(`### Manifest names against the store (${manifestPath})`);
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const names = [...new Set((manifest.segments ?? []).map((segment) => segment.img).filter(Boolean))];
    const bare = (value) => String(value).replace(/\.[a-z0-9]+$/i, "").toLowerCase();
    const storedBare = assets.map((asset) => ({ asset, key: bare(asset.publicId.split("/").pop() ?? "") }));
    for (const name of names) {
      const wanted = bare(name);
      const matches = storedBare.filter(({ key: storedKey }) => storedKey === wanted || storedKey.startsWith(wanted + "-"));
      say(
        matches.length
          ? `- MATCHED ${name} -> ${matches.map(({ asset }) => asset.publicId).join(", ")}`
          : `- NOT IN STORE ${name}`,
      );
    }
  } catch (error) {
    failures.push({ manifest: manifestPath, message: error instanceof Error ? error.message : String(error) });
    say(`MANIFEST READ FAILED for ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

say("");
say(failures.length ? `RESULT: ${failures.length} listing request(s) failed. This is a failed measurement, not an empty store.` : "RESULT: every listing request answered.");

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
if (failures.length) process.exit(1);
