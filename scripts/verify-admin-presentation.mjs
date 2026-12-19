#!/usr/bin/env node
// One card, one table, one empty state, one type scale.
//
// The panel grew screen by screen, so dozens of files draw their own card surface,
// 21 draw their own <table>, and 23 write their own empty sentence. Rewriting all of
// them in one commit would be a rewrite of the panel, so this gate does two things
// instead: it forbids new ones, and it holds the existing ones in a list that can only
// shrink. A listed file that no longer has the pattern is a failure too, so the list
// cannot quietly stay full of files that are already clean.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const failures = [];

const PRIMITIVES = {
  "src/features/admin/components/ui/admin-card.tsx": ["export function AdminCard", "export function AdminCardGrid"],
  "src/features/admin/components/ui/admin-table.tsx": ["export function AdminTable", "export type AdminColumn"],
  "src/features/admin/components/ui/admin-empty-state.tsx": ["export function AdminEmptyState"],
  "src/features/admin/components/ui/admin-page-header.tsx": ["export function AdminPageHeader"],
  "src/features/admin/components/ui/admin-type.ts": ["export const ADMIN_TYPE"],
};
for (const [path, tokens] of Object.entries(PRIMITIVES)) {
  if (!existsSync(join(ROOT, path))) {
    failures.push(`missing presentation primitive: ${path}`);
    continue;
  }
  const source = readFileSync(join(ROOT, path), "utf8");
  for (const token of tokens) {
    if (!source.includes(token)) failures.push(`${path} must export ${token}`);
  }
}

const DEBT_PATH = "scripts/admin-presentation-debt.json";
if (!existsSync(join(ROOT, DEBT_PATH))) failures.push(`missing ${DEBT_PATH}; it records the screens still drawing their own surfaces`);
const debt = existsSync(join(ROOT, DEBT_PATH))
  ? JSON.parse(readFileSync(join(ROOT, DEBT_PATH), "utf8"))
  : { tables: [], cards: [] };

function walk(dir) {
  if (!existsSync(join(ROOT, dir))) return [];
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else if (entry.isFile() && path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

const scanned = [...walk("src/app/(admin)/admin"), ...walk("src/features/admin")].filter(
  (path) => !path.includes("/components/ui/"),
);

// A surface drawn by hand: the card container classes, or a raw table.
const CARD_PATTERN = /rounded-2xl border border-brand-gold\/1[02] bg-black\/1[05]/;
const TABLE_PATTERN = /<table[\s>]/;

const found = { tables: [], cards: [] };
for (const path of scanned) {
  const source = readFileSync(join(ROOT, path), "utf8");
  const file = relative(ROOT, path);
  if (TABLE_PATTERN.test(source)) found.tables.push(file);
  if (CARD_PATTERN.test(source)) found.cards.push(file);
}

for (const kind of ["tables", "cards"]) {
  const listed = new Set(debt[kind] ?? []);
  for (const file of found[kind]) {
    if (!listed.has(file)) {
      failures.push(
        kind === "tables"
          ? `${file}: draws its own <table>; use AdminTable from @/features/admin/components/ui/admin-table`
          : `${file}: draws its own card surface; use AdminCard from @/features/admin/components/ui/admin-card`,
      );
    }
  }
  for (const file of listed) {
    if (!existsSync(join(ROOT, file))) {
      failures.push(`${DEBT_PATH}: ${file} no longer exists; remove it from ${kind}`);
    } else if (!found[kind].includes(file)) {
      failures.push(`${DEBT_PATH}: ${file} no longer draws its own ${kind === "tables" ? "table" : "card"}; remove it from ${kind}`);
    }
  }
}

// The screens rebuilt in this program are the reference implementations: they must
// use the primitives, so the next screen has somewhere to copy from.
const REFERENCE = [
  ["src/app/(admin)/admin/analytics/page.tsx", "AdminPageHeader"],
  ["src/app/(admin)/admin/analytics/sections/kids.tsx", "AdminCard"],
  ["src/app/(admin)/admin/analytics/sections/growth.tsx", "AdminCard"],
];
for (const [path, token] of REFERENCE) {
  const source = existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : "";
  if (!source.includes(token)) failures.push(`${path} must use ${token}`);
}

if (failures.length) {
  failures.forEach((failure) => console.error(`❌ ${failure}`));
  process.exit(1);
}
console.log(
  `✅ Admin presentation: 5 primitives, ${found.tables.length} screens still owning a table, ${found.cards.length} still owning a card surface (all listed, none added).`,
);
