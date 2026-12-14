#!/usr/bin/env node
/**
 * Re-ask YouTube whether the ids we call removed are still removed.
 *
 * The list in src/features/videos/data/unavailable-youtube-ids.ts marks cards that point at a
 * deleted video. A list like that rots in one direction that matters: a video gets restored,
 * and the site keeps telling readers it is gone. So this check asks YouTube's oEmbed endpoint
 * for every id in the list and fails if one comes back alive. It is a guard, not a census: the
 * endpoint answers for each id, and the exit code follows the answers.
 *
 * Run: node scripts/check-youtube-availability.mjs
 *      node scripts/check-youtube-availability.mjs <id> [<id>...]   # ask about other ids
 */
import { readFileSync } from "node:fs";

const source = readFileSync("src/features/videos/data/unavailable-youtube-ids.ts", "utf8");
const listed = [...source.matchAll(/"([A-Za-z0-9_-]{11})",?\s*(?:\/\/.*)?$/gm)].map((match) => match[1]);
const asked = process.argv.slice(2);
const ids = asked.length > 0 ? asked : listed;

if (ids.length === 0) {
  console.error("No ids to check: the list parsed empty, which is a broken parse, not a clean bill.");
  process.exit(1);
}

const alive = [];
const unavailable = [];
const unknown = [];

for (const id of ids) {
  const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`;
  let status = 0;
  try {
    const response = await fetch(url, { method: "GET" });
    status = response.status;
  } catch (error) {
    unknown.push(`${id} request failed: ${error.message}`);
    continue;
  }
  if (status === 404) unavailable.push(id);
  else if (status === 200) alive.push(id);
  else unknown.push(`${id} answered ${status}, which is neither alive nor gone`);
}

for (const id of unavailable) console.log(`  gone  ${id}`);
for (const id of alive) console.log(`  ALIVE ${id} - remove it from the list`);
for (const line of unknown) console.log(`  ?     ${line}`);

if (asked.length > 0) process.exit(0);

const problems = [];
if (alive.length > 0) problems.push(`${alive.length} listed id(s) answer 200 at YouTube and must come out of the list`);
if (unknown.length > 0) problems.push(`${unknown.length} id(s) could not be answered for`);
if (problems.length > 0) {
  console.error(`\nYouTube availability check failed: ${problems.join("; ")}.`);
  process.exit(1);
}

console.log(`\nYouTube availability check passed: all ${unavailable.length} listed id(s) still answer 404 at YouTube.`);
