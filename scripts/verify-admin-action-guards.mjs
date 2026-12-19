import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// OMNIS P14-01: every exported server action under src/app/(admin)/admin must authenticate
// the admin near the top of the function. Static check, no database needed.
const ROOT = process.env.ADMIN_ACTIONS_ROOT ?? "src/app/(admin)/admin";
const GUARD = /requireAdmin|requireOmnis|requireAnyAdmin|assertAdmin|enforceAdmin/;
function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
const failures = [];
let checked = 0;
for (const file of walk(ROOT).filter((f) => /actions?\.ts$/.test(f) || /-actions\.ts$/.test(f))) {
  const source = readFileSync(file, "utf8");
  if (!source.slice(0, 80).includes('"use server"')) continue;
  for (const m of source.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]{0,600})/g)) {
    checked += 1;
    if (!GUARD.test(m[2])) failures.push(`${file}: ${m[1]}`);
  }
}
if (failures.length) {
  console.error("Admin server actions without an admin guard near the top:");
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}

// Review finding P1 (2026-12-02): saveSurahAction mutated quran_surahs with only
// knowledge.manage while every sibling knowledge edit required step-up. Every
// exported action in the knowledge admin file must now require step-up too.
const knowledgeActions = "src/app/(admin)/admin/knowledge/actions.ts";
const knowledgeSource = readFileSync(knowledgeActions, "utf8");
const missingStepUp = [];
for (const m of knowledgeSource.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]{0,900})/g)) {
  if (!/requireAdminStepUp\(/.test(m[2])) missingStepUp.push(m[1]);
}
if (missingStepUp.length) {
  console.error("Knowledge admin actions without step-up re-authentication:");
  for (const name of missingStepUp) console.error(` - ${knowledgeActions}: ${name}`);
  process.exit(1);
}
console.log(`Admin server action guard check passed (${checked} actions).`);
