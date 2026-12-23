// Fails when a page or component asks for an /api path that has no route handler.
//
// This exists because a taxonomy change can move pages without moving API
// routes: during the 2026 site restructure a bulk path rewrite turned a
// dashboard's fetch("/api/plans/active") into fetch("/api/wird/plan/active"),
// which no route answers. Every route check passed, because the route was
// still there at its old path — the page just fetched nothing, silently.
//
// Run: node scripts/verify-api-references.mjs
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const apiRoot = join(root, 'src', 'app', 'api');
const failures = [];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// Every directory under src/app/api that holds a route handler is one endpoint.
const endpointDirs = walk(apiRoot)
  .filter((file) => /route\.(ts|js|tsx)$/.test(file))
  .map((file) => relative(apiRoot, file).split(/[\\/]/).slice(0, -1));

function segmentMatches(part, value) {
  if (/^\[\[\.\.\..+\]\]$/.test(part)) return true;
  if (/^\[\.\.\..+\]$/.test(part)) return true;
  if (/^\[.+\]$/.test(part)) return value !== undefined && value !== '';
  return part === value;
}

function matchesEndpoint(segments, isPrefix) {
  return endpointDirs.some((endpoint) => {
    if (isPrefix) {
      // A template literal is only checked as far as its static prefix, so any
      // endpoint that continues those segments is a match.
      if (segments.length > endpoint.length) return false;
    } else if (endpoint.length !== segments.length) {
      return false;
    }
    return segments.every((value, index) => segmentMatches(endpoint[index], value));
  });
}

const sourceFiles = walk(join(root, 'src')).filter((file) => /\.(tsx?|mjs)$/.test(file));
const seen = new Set();

// A literal that is compared against a pathname is not a call.
//
// This check used to treat every string beginning with /api/ as a call site, so a predicate that
// classifies request paths read as a request: src/lib/auth/access-jwt.ts compared a pathname to
// "/api/admin" and this reported a missing route handler for a path nothing fetches. The failure was
// wrong, and it cost a lane an afternoon of looking for a route that was never being called.
//
// The test is position, not vocabulary: a literal on either side of a comparison, or the argument of
// startsWith/endsWith/includes, is being matched against something that already exists at runtime.
// Everything else keeps the broad treatment it had - including a literal assigned to a variable and
// fetched later, which is a real call this check should still catch.
// A literal compared with ===, !==, startsWith, includes, endsWith, match, test or indexOf is a
// predicate over a path, and a bare "/api/" is a prefix, not an endpoint. Everything else - a call,
// a link, a redirect, a form action, a constant, a list of callback URLs - is still checked, so a
// route that moves is still caught.
const COMPARED_AGAINST_A_VALUE = /(?:===|!==|==|!=|\.startsWith\(|\.includes\(|\.endsWith\(|\.match\(|\.test\(|indexOf\(|\bcase\s+|!\s*)\s*$/;
const BARE_PREFIX = /^\/api\/$/;

// A reference that is deliberately not a route under src/app/api, with the reason it is not. Nothing
// is in the list today. An entry that stops matching is reported too, so it cannot rot into a
// permanent exemption - the rule that the ratchet and the presentation debt file both follow.
const NOT_A_ROUTE = [
  // { file: "src/x.ts", literal: "/api/y", reason: "..." },
];

for (const file of sourceFiles) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/["'`](\/api\/[A-Za-z0-9\-_/[\]$.{}:]*)/g)) {
    const before = text.slice(Math.max(0, match.index - 80), match.index);
    if (COMPARED_AGAINST_A_VALUE.test(before) || BARE_PREFIX.test(match[1])) continue;
    // A template literal is checked up to its first interpolation: a prefix that
    // matches an endpoint directory is enough, the rest is a parameter value.
    const raw = match[1];
    // A template literal or a trailing slash means the rest is built at runtime
    // ("/api/videos/" + id + "/like"), so only the static prefix is checked.
    const isPrefix = raw.includes('${') || raw.includes('/"') === false && raw.endsWith('/');
    const literal = raw.split('${')[0].split('?')[0].split('#')[0];
    const segments = literal.split('/').filter(Boolean).slice(1);
    if (segments.length === 0) continue;
    const key = literal + ' :: ' + relative(root, file);
    if (seen.has(key)) continue;
    seen.add(key);
    const allowed = NOT_A_ROUTE.find((entry) => entry.file === relative(root, file) && entry.literal === literal);
    if (allowed) continue;
    if (!matchesEndpoint(segments, isPrefix)) {
      failures.push(`${relative(root, file)} calls ${literal}, which has no route handler under src/app/api`);
    }
  }
}

for (const entry of NOT_A_ROUTE) {
  if (!seen.has(entry.literal + ' :: ' + entry.file)) {
    failures.push(`${entry.file} no longer references ${entry.literal}; remove it from NOT_A_ROUTE`);
  }
}

if (failures.length) {
  console.error('API reference check failed:');
  for (const failure of failures) console.error('  - ' + failure);
  process.exit(1);
}
console.log(`API reference check passed: ${seen.size} call sites resolve to a route handler.`);
