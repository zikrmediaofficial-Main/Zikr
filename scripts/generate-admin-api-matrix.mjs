#!/usr/bin/env node
/**
 * The admin API permission matrix is generated from the code that enforces it.
 *
 * The permissions a route requires are decided by the guard call in the handler,
 * and nowhere else. Writing them down a second time in a Markdown table means two
 * copies that disagree quietly: the table says `video.manage` while the handler
 * asks for `video.read`, and a reader believes the table. The role list taught us
 * that lesson three times in one day - a CHECK constraint, a PL/pgSQL array and a
 * TypeScript map, each a copy of the others.
 *
 * So this script is the projection, not a source: it reads every handler in
 * src/app/api/admin, takes the permissions from the guard calls, and writes the
 * table. `--check` compares the committed file with what it would write, and
 * fails when they differ. The prose after the em dash in each row is preserved
 * verbatim - it is the part a person wrote, and it is not derivable.
 *
 *   node scripts/generate-admin-api-matrix.mjs          # write the file
 *   node scripts/generate-admin-api-matrix.mjs --check  # fail if it is stale
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const MATRIX = "docs/admin/ADMIN_API_PERMISSION_MATRIX_2026-11-06.md";
const API_ROOT = "src/app/api/admin";
const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"];

const HANDLER = /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*\(/g;
const GUARDS = [
  /\brequireAdminApi\s*\(\s*["']([a-z][a-z0-9_.]*)["']/g,
  /\brequireAdminPermission\s*\(\s*["']([a-z][a-z0-9_.]*)["']/g,
  /\brequireAdminStepUpApi\s*\(\s*["']([a-z][a-z0-9_.]*)["']/g,
  /\bprofilePermission\s*\(\s*[\w.]+\.profile\s*,\s*["']([a-z][a-z0-9_.]*)["']/g,
];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (entry === "route.ts") out.push(path);
  }
  return out;
}

function apiPathOf(file) {
  const rel = relative(API_ROOT, file).split(sep).join("/");
  return "/api/admin/" + rel.replace(/\/?route\.ts$/, "");
}

function handlersOf(source) {
  const found = [...source.matchAll(HANDLER)].filter((m) => METHODS.includes(m[1]));
  return found.map((m, i) => ({
    method: m[1],
    body: source.slice(m.index, found[i + 1]?.index ?? source.length),
  }));
}

function permissionsOf(body) {
  const seen = [];
  for (const pattern of GUARDS) {
    for (const match of body.matchAll(pattern)) {
      if (!seen.includes(match[1])) seen.push(match[1]);
    }
  }
  return seen;
}

/** The prose a person wrote, kept verbatim: everything from the first em dash. */
function noteOf(cell) {
  const at = cell.indexOf("—");
  return at === -1 ? "" : cell.slice(at).trim();
}

function readCommittedCells() {
  const cells = new Map();
  let text = "";
  try {
    text = readFileSync(MATRIX, "utf8");
  } catch {
    return notes;
  }
  for (const line of text.split("\n")) {
    const row = line.match(/^\|\s*([A-Z]+)\s*\|\s*`([^`]+)`\s*\|(.*)\|\s*$/);
    if (!row) continue;
    cells.set(`${row[1]} ${row[2]}`, row[3].trim());
  }
  return cells;
}

function render() {
  const committed = readCommittedCells();
  const text = readFileSync(MATRIX, "utf8");
  const lines = text.split("\n");
  const isRow = (line) => /^\|\s*(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*\|/.test(line);
  const rowIndexes = lines.map((line, i) => (isRow(line) ? i : -1)).filter((i) => i >= 0);
  const firstRow = rowIndexes[0];
  const lastRow = rowIndexes[rowIndexes.length - 1];
  const preamble = lines.slice(0, firstRow);
  const tail = lines.slice(lastRow + 1);

  const rows = [];
  for (const file of walk(API_ROOT).sort()) {
    const source = readFileSync(file, "utf8");
    const path = apiPathOf(file);
    for (const { method, body } of handlersOf(source)) {
      const permissions = permissionsOf(body);
      const key = `${method} ${path}`;
      const committedCell = committed.get(key) ?? "";
      const documented = [...committedCell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      // When the code still asks for what the row already says, the row is kept
      // byte for byte: the prose in it is a person's, and a regeneration that
      // rewrote it would drop the sentences nobody can regenerate.
      const same = permissions.length > 0 && documented.length === permissions.length &&
        permissions.every((p) => documented.includes(p));
      const cell = same
        ? committedCell
        : permissions.length
          ? permissions.map((p) => "`" + p + "`").join(", ") + (noteOf(committedCell) ? " " + noteOf(committedCell) : "")
          : committedCell || "بدون صلاحية";
      rows.push(`| ${method} | \`${path}\` | ${cell} |`);
    }
  }
  rows.sort((a, b) => {
    const [, am, ap] = a.match(/^\| (\w+) \| `([^`]+)`/) ?? [];
    const [, bm, bp] = b.match(/^\| (\w+) \| `([^`]+)`/) ?? [];
    return ap.localeCompare(bp) || am.localeCompare(bm);
  });

  return [...preamble, ...rows, ...tail].join("\n");
}

const generated = render();
if (process.argv.includes("--check")) {
  let committed = "";
  try {
    committed = readFileSync(MATRIX, "utf8");
  } catch {
    console.error(`generate-admin-api-matrix: ${MATRIX} is missing`);
    process.exit(1);
  }
  if (committed.trimEnd() !== generated.trimEnd()) {
    const committedRows = new Set(committed.split("\n"));
    const generatedRows = new Set(generated.split("\n"));
    const missing = [...generatedRows].filter((r) => !committedRows.has(r) && r.startsWith("|"));
    const extra = [...committedRows].filter((r) => !generatedRows.has(r) && r.startsWith("|"));
    console.error("generate-admin-api-matrix: the committed matrix does not match the code.");
    for (const row of missing.slice(0, 8)) console.error("  code says:  " + row);
    for (const row of extra.slice(0, 8)) console.error("  file says:  " + row);
    console.error("  run: node scripts/generate-admin-api-matrix.mjs");
    process.exit(1);
  }
  console.log("admin API permission matrix matches the code");
} else {
  writeFileSync(MATRIX, generated);
  console.log(`admin API permission matrix written: ${generated.split("\n").length - 6} handlers`);
}
