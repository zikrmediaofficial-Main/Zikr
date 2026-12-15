// Every file under .github/workflows must parse as YAML.
//
// On 2026-12-15 main carried .github/workflows/preview-contrast.yml with three committed
// conflict markers. A file like that is not valid YAML, so the workflow failed at creation:
// the run has created_at equal to updated_at, no jobs at all, and conclusion failure - which
// reads as "the workflow ran and failed" to anyone who does not open it. Nothing between the
// push and main had parsed the file, so the break reached production and stayed there.
//
// This check is the thing that would have caught it at the gate. It needs no runner, no
// install beyond the yaml package, and it says the file and the line.
//
// A conflict marker is reported as itself rather than as a generic parse error, because
// "line 49: conflict marker <<<<<<< HEAD" names the mistake and "unexpected scalar" does not.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = process.argv[2] ?? ".github/workflows";
const files = readdirSync(root)
  .filter(name => name.endsWith(".yml") || name.endsWith(".yaml"))
  .sort();

if (files.length === 0) {
  console.error(`No workflow files found under ${root}.`);
  process.exit(1);
}

const markers = /^(<<<<<<<|=======|>>>>>>>)( |$)/m;
let failed = 0;

for (const name of files) {
  const path = join(root, name);
  const source = readFileSync(path, "utf8");

  const marker = markers.exec(source);
  if (marker) {
    const line = source.slice(0, marker.index).split("\n").length;
    console.error(`${path}:${line}: unresolved merge conflict marker "${marker[1].trim()}"`);
    failed += 1;
    continue;
  }

  try {
    const document = parse(source);
    if (!document || typeof document !== "object") {
      console.error(`${path}: the file parses to ${document === null ? "null" : typeof document}, not a workflow mapping`);
      failed += 1;
      continue;
    }
    // A workflow without jobs never starts anything; that is a silent gate, not a workflow.
    if (!document.jobs || Object.keys(document.jobs).length === 0) {
      console.error(`${path}: no jobs defined, so this workflow can never do anything`);
      failed += 1;
    }
  } catch (error) {
    const where = error.linePos?.[0];
    const at = where ? `${path}:${where.line}:${where.col}` : path;
    console.error(`${at}: ${error.message.split("\n")[0]}`);
    failed += 1;
  }
}

if (failed > 0) {
  console.error(`\n${failed} of ${files.length} workflow files do not parse. A workflow that cannot be parsed fails at creation with no jobs, which reads as a failed run.`);
  process.exit(1);
}

console.log(`${files.length} workflow files parse.`);
