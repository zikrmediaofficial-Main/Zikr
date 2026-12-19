/**
 * Rebuild the shipping map from OpenStreetMap, or fail loudly.
 *
 * build-osm-chunk.mjs reads an extract that was never in the tree, so the chunk
 * that ships could not be rebuilt by anyone: the provenance line in raml.json
 * records an origin, a size and a timestamp, and nothing records what was asked
 * for or from where. This pins the three things that were missing - the window,
 * the date and the query - and then proves the result: the rebuilt chunk must
 * hash to the committed raml.json byte for byte. If it does not, this exits
 * non-zero and says how the map differs, so a rebuild can never quietly ship a
 * different city.
 *
 *   node scripts/rebuild-osm-chunk.mjs                      fetch, rebuild, compare
 *   node scripts/rebuild-osm-chunk.mjs --extract path.json  rebuild from a file
 *
 * Overpass is a public service with a rate limit and a queue: this makes one
 * request and reports what it got. A date-pinned query asks for the database as
 * it stood at that moment, which is the only way a rebuild can reproduce a
 * chunk built earlier.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const CHUNK = "src/features/kids/components/games/taxi/raml/raml.json";
const WORK = "/tmp/zikr-osm";

/** The shipped chunk's own provenance line, and what it must hash to. */
const ORIGIN = [31.199062, 29.898171];
const HALF_METRES = 350;
const SOURCE_DATE = "2026-12-16T00:03:33Z";
const EXPECTED_SHA256 = "e40e027c3591729b98e32c1344a3e74d078533b15f48c1f87737810554e7f0e7";
/** The build that produced the shipped chunk: 275 buildings, 190 of them infill. */
const BUILD = {
  id: "raml",
  nameAr: "محطة الرمل",
  nameEn: "Raml Station",
  half: String(HALF_METRES),
  infill: "275",
};

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);

const metresToLat = (metres) => metres / 111320;
const metresToLon = (metres, lat) => metres / (111320 * Math.cos((lat * Math.PI) / 180));

const [lat0, lon0] = ORIGIN;
const south = lat0 - metresToLat(HALF_METRES);
const north = lat0 + metresToLat(HALF_METRES);
const west = lon0 - metresToLon(HALF_METRES, lat0);
const east = lon0 + metresToLon(HALF_METRES, lat0);
const bbox = [south, west, north, east].map((value) => value.toFixed(6)).join(",");

// The query is pinned: every building, highway and railway in the window, with
// the nodes they need, as the database stood on SOURCE_DATE.
const SELECT = `(
  way["building"](${bbox});
  way["highway"](${bbox});
  way["railway"](${bbox});
);
out body;
>;
out skel qt;`;
const QUERY = `[out:json][timeout:180][date:"${SOURCE_DATE}"];\n${SELECT}`;
// Some mirrors refuse a date-pinned query outright. Asking for the current data
// instead is worth trying, because the comparison to the committed chunk still
// fails loudly if the map has moved - but the result is then NOT date-pinned and
// the run says so, so nobody mistakes it for a reproduction.
const QUERY_UNDATED = `[out:json][timeout:180];\n${SELECT}`;

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function fetchExtract(target) {
  for (const endpoint of ENDPOINTS) {
    for (const [label, query] of [["date-pinned", QUERY], ["undated", QUERY_UNDATED]]) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          // Overpass refuses requests without a user agent, and its policy asks
          // for one that says who is asking.
          "User-Agent": "ZikrChunkBuilder/1.0 (reproducible map rebuild; zikrmedia)",
        },
        body: new URLSearchParams({ data: query }),
      });
      const text = await response.text();
      if (!response.ok) {
        // Overpass says what is wrong with the query in the body of a 400, and a
        // bare status is the difference between "the network" and "our query".
        const detail = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
        console.error(`${endpoint}: HTTP ${response.status} - ${detail}`);
        continue;
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        console.error(`${endpoint}: not JSON (${text.slice(0, 120).replace(/\s+/g, " ")})`);
        continue;
      }
      if (!Array.isArray(parsed.elements) || parsed.elements.length === 0) {
        console.error(`${endpoint}: no elements`);
        continue;
      }
      writeFileSync(target, text);
      console.log(`fetched ${parsed.elements.length} elements from ${endpoint} with the ${label} query`);
      if (label === "undated") {
        console.log("NOT DATE-PINNED: this extract is whatever the mirror served today, so a match proves the map has not moved and a mismatch proves nothing");
      }
      return true;
    } catch (cause) {
      // "fetch failed" alone says nothing about whether it was DNS, egress or the
      // server, and the three need different answers.
      const reason = cause instanceof Error ? cause.message : String(cause);
      const underlying = cause instanceof Error ? cause.cause : undefined;
      const detail =
        underlying && typeof underlying === "object"
          ? ` (${(underlying.code ?? underlying.name ?? "cause")}: ${underlying.message ?? ""})`.trimEnd()
          : "";
      console.error(`${endpoint}: ${reason}${detail}`);
    }
    }
  }
  return false;
}

/**
 * The extract is a committed artefact, not a live dependency.
 *
 * A mirror that serves a different day is the failure mode this whole file exists
 * to prevent: the rebuild would still "work" and quietly produce a different map.
 * So the bytes are pinned. The manifest holds the sha256 of the extract the chunk
 * was built from, and a rebuild from anything else is refused rather than
 * absorbed.
 */
const EXTRACT = "scripts/osm/raml-extract.json";
const EXTRACT_HASH = "scripts/osm/raml-extract.sha256";

const extract = args.get("extract") ?? EXTRACT;
const rebuilt = join(WORK, "rebuilt-raml.json");

mkdirSync(dirname(extract), { recursive: true });

if (args.has("extract")) {
  if (!existsSync(extract)) {
    console.error(`no extract at ${extract}`);
    process.exit(1);
  }
} else if (!(await fetchExtract(extract))) {
  console.error("every Overpass endpoint refused or timed out; nothing was rebuilt");
  process.exit(1);
}

const extractHash = sha256(readFileSync(extract));
console.log(`extract ${extract} sha256 ${extractHash}`);
if (existsSync(EXTRACT_HASH)) {
  const pinned = readFileSync(EXTRACT_HASH, "utf8").trim().split(/\s+/)[0];
  if (pinned && pinned !== extractHash) {
    console.error(
      [
        "this extract is not the one the shipped chunk was built from",
        `  pinned:  ${pinned}`,
        `  present: ${extractHash}`,
        "  a mirror serving a different day is exactly what this check is for; refusing to rebuild",
      ].join("\n"),
    );
    process.exit(1);
  }
  console.log(`extract matches the pinned sha256 ${pinned}`);
} else if (!args.has("allow-unpinned")) {
  mkdirSync(dirname(EXTRACT_HASH), { recursive: true });
  writeFileSync(EXTRACT_HASH, `${extractHash}  ${extract}\n`);
  console.log(`no pin was recorded; wrote ${EXTRACT_HASH} - commit it with the extract`);
}

try {
  execFileSync(
    process.execPath,
    [
      "scripts/build-osm-chunk.mjs",
      "--in", extract,
      "--out", rebuilt,
      "--id", BUILD.id,
      "--name-ar", BUILD.nameAr,
      "--name-en", BUILD.nameEn,
      "--half", BUILD.half,
      "--infill", BUILD.infill,
    ],
    { stdio: "inherit" },
  );
} catch {
  console.error("the build itself refused this extract; see the message above");
  process.exit(1);
}

const actual = sha256(readFileSync(rebuilt));
const committed = sha256(readFileSync(CHUNK));

if (actual === committed) {
  console.log(`rebuilt chunk matches the committed ${CHUNK} byte for byte (sha256 ${actual})`);
  process.exit(0);
}

const a = JSON.parse(readFileSync(rebuilt, "utf8"));
const b = JSON.parse(readFileSync(CHUNK, "utf8"));
const count = (chunk) => ({
  buildings: chunk.buildings.length,
  generated: chunk.buildings.filter((building) => building.g === 1).length,
  roads: chunk.roads.length,
  rails: chunk.rails.length,
});
console.error(
  [
    "the rebuilt chunk does NOT match the committed one",
    `  rebuilt:   ${JSON.stringify(count(a))} sha256 ${actual}`,
    `  committed: ${JSON.stringify(count(b))} sha256 ${committed}${committed === EXPECTED_SHA256 ? "" : " (not the expected hash either)"}`,
    `  rebuilt source ${a.source ?? "(none)"}, committed source ${b.source ?? "(none)"}`,
    "  a map that cannot be rebuilt is a map that cannot be fixed: do not ship this rebuild",
  ].join("\n"),
);
process.exit(1);
