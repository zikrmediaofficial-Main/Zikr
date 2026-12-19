// Which Supabase client a file imports decides its budget, so the boundary
// between the two clients is the thing worth asserting.
//
// src/lib/supabase/server.ts is the request-path client: 5s, no retry, because
// that is what a reader can afford to wait. src/lib/supabase/admin-rest.ts is the
// background client: 30s, two retries, because a job can. A call site that picks
// the wrong module inherits the wrong budget silently, which is how a page came to
// spend 24 seconds waiting on a database and how Cloudflare started answering 1102.
//
// Two rules, both about the import rather than the call:
//   1. Job scripts must not import the request-path client.
//   2. A request-path file that borrows the background client must pass its own
//      budget at every call, because the module default there is the job's.
// Rule 2 has a short list of borrowers; each one states its numbers, so the list
// can grow without the rule needing an edit.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const REQUEST_CLIENT = "lib/supabase/server";
const BACKGROUND_CLIENT = "lib/supabase/admin-rest";
const HELPERS = ["supabaseServerAnonRequest", "supabaseServerAdminRequest", "supabaseServerContentRequest"];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "tests") continue;
      walk(path, out);
    } else if (/\.(ts|tsx|mjs)$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

function imports(source, module) {
  return new RegExp(`from\\s+"[^"]*${module.replace("/", "\\/")}"`).test(
    source
  );
}

function callsWithoutBudget(source) {
  const offenders = [];
  const pattern = new RegExp(
    `\\b(?:${HELPERS.join("|")})\\b\\s*(?:<[^;()]{0,300}>)?\\s*\\(`,
    "g"
  );
  for (const match of source.matchAll(pattern)) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let end = open;
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === "(") depth += 1;
      else if (source[i] === ")") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const call = source.slice(match.index, end + 1);
    if (!/timeoutMs/.test(call) || !/retries/.test(call)) {
      offenders.push(source.slice(0, match.index).split("\n").length);
    }
  }
  return offenders;
}

const jobScripts = walk("scripts");
const appFiles = walk("src/app");
const failures = [];

for (const file of jobScripts) {
  const source = readFileSync(file, "utf8");
  if (imports(source, REQUEST_CLIENT)) {
    failures.push(
      `${file} is background work but imports the request-path client`
    );
  }
}

let borrowers = 0;
for (const file of appFiles) {
  const source = readFileSync(file, "utf8");
  if (!imports(source, BACKGROUND_CLIENT)) continue;
  borrowers += 1;
  const lines = callsWithoutBudget(source);
  if (lines.length) {
    failures.push(
      `${file} borrows the background client on a request path without its own budget at line ${lines.join(", ")}`
    );
  }
}

assert.deepEqual(
  failures,
  [],
  `Supabase client boundary broken:\n${failures.join("\n")}`
);

console.log(
  `supabase-client-boundary: ${jobScripts.length} job scripts on the background client, ${borrowers} request-path files borrowing it with their own budget`
);
