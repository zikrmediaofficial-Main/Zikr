import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  BACKGROUND_FAMILIES,
  CONTROL_WIRING,
  PLAN_KIND_LABELS_AR,
  TYPE_PLAN_KINDS,
  clockLabel,
  generationStartFor,
  minutesOfDay,
  parseTypeSettingsPatch,
  publishTimeRows,
  publishTimesFromRows,
  weekdaysLabelAr,
} from "../../src/features/admin/video-types/type-settings";

/**
 * One row per video type, and the rules its writer obeys.
 *
 * The screen sends a patch and the route parses it with the same function, so the interesting assertions are
 * the refusals: a schedule that quietly became midnight, or a plan that names nothing, would both save and
 * then do nothing - which is the failure mode this screen exists to avoid.
 */

// 1. A full patch is accepted, and only the keys it carries are in it.
const full = parseTypeSettingsPatch({
  active: true,
  planKind: "khatmah",
  planRef: "mushaf-khatmah",
  templateSlug: "emerald",
  backgroundFamily: "painted",
  generationLeadMinutes: 25,
  dailyTarget: 4,
  platforms: ["site", "youtube"],
  publishTimes: [{ time: "06:30", weekdays: [0, 2, 4], platforms: ["site"] }],
});
assert.equal(full.ok, true);
if (full.ok) {
  assert.deepEqual(Object.keys(full.patch).sort(), [
    "active",
    "backgroundFamily",
    "dailyTarget",
    "generationLeadMinutes",
    "planKind",
    "planRef",
    "platforms",
    "publishTimes",
    "templateSlug",
  ]);
}

// 2. A partial patch touches only what it names: saving the lead cannot clear the template.
const partial = parseTypeSettingsPatch({ generationLeadMinutes: 15 });
assert.equal(partial.ok, true);
if (partial.ok) assert.deepEqual(partial.patch, { generationLeadMinutes: 15 });

// 3. Every refusal, by name.
const refusals: Array<[unknown, RegExp]> = [
  [null, /تعذر قراءة الطلب/],
  [{}, /لا يوجد ما يُحفظ/],
  [{ planKind: "whatever" }, /نوع الخطة غير معروف/],
  [{ publishTimes: [{ time: "6:30", weekdays: [1], platforms: [] }] }, /وقت نشر غير صالح/],
  [{ publishTimes: [{ time: "25:00", weekdays: [1], platforms: [] }] }, /وقت نشر غير صالح/],
  [{ publishTimes: [{ time: "06:30", weekdays: [9], platforms: [] }] }, /وقت نشر غير صالح/],
  [{ publishTimes: [{ time: "06:30", weekdays: [], platforms: [] }] }, /وقت نشر غير صالح/],
  [
    {
      publishTimes: [
        { time: "06:30", weekdays: [1], platforms: [] },
        { time: "06:30", weekdays: [1], platforms: [] },
      ],
    },
    /وقت نشر غير صالح/,
  ],
  [{ generationLeadMinutes: 5000 }, /مهلة التوليد/],
  [{ generationLeadMinutes: 1.5 }, /مهلة التوليد/],
  [{ dailyTarget: 400 }, /الهدف اليومي/],
  [{ backgroundFamily: "neon" }, /عائلة الخلفية/],
  [{ platforms: ["myspace"] }, /منصة غير معروفة/],
  [{ active: "yes" }, /حالة التشغيل/],
];
for (const [body, pattern] of refusals) {
  const parsed = parseTypeSettingsPatch(body);
  assert.equal(parsed.ok, false, `expected a refusal for ${JSON.stringify(body)}`);
  if (!parsed.ok) assert.match(parsed.errorAr, pattern);
}

// 4. Clearing a field is a value, not an omission: null means "as the factory decides".
const cleared = parseTypeSettingsPatch({ templateSlug: null, backgroundFamily: null, dailyTarget: null });
assert.equal(cleared.ok, true);
if (cleared.ok) {
  assert.equal(cleared.patch.templateSlug, null);
  assert.equal(cleared.patch.backgroundFamily, null);
  assert.equal(cleared.patch.dailyTarget, null);
}

// 5. Times: the arithmetic the row prints, including the one that crosses midnight.
assert.equal(minutesOfDay("06:30"), 390);
assert.equal(clockLabel(390), "06:30");
assert.equal(generationStartFor("06:30", 10), "06:20");
assert.equal(generationStartFor("00:05", 10), "23:55");
assert.equal(generationStartFor("20:00", 0), "20:00");
assert.equal(generationStartFor("nonsense", 10), null);

// 6. Rows in and out: one row per weekday, and back to one entry per time.
const rows = publishTimeRows("quran", [{ time: "06:30", weekdays: [0, 1], platforms: ["site", "youtube"] }]);
assert.equal(rows.length, 2);
assert.deepEqual(rows[0], {
  type_slug: "quran",
  weekday: 0,
  time_local: "06:30:00",
  timezone: "Africa/Cairo",
  platforms: ["site", "youtube"],
  active: true,
});
const back = publishTimesFromRows([
  { time_local: "06:30:00", weekday: 0, platforms: ["site", "youtube"] },
  { time_local: "06:30:00", weekday: 1, platforms: ["site", "youtube"] },
  { time_local: "20:00:00", weekday: 5, platforms: ["site"] },
]);
assert.equal(back.length, 2);
assert.deepEqual(back[0], { time: "06:30", weekdays: [0, 1], platforms: ["site", "youtube"] });
assert.equal(back[1].time, "20:00");

// 7. Labels the screen prints.
assert.equal(weekdaysLabelAr([0, 1, 2, 3, 4, 5, 6]), "كل يوم");
assert.equal(weekdaysLabelAr([5]), "الجمعة");
assert.equal(TYPE_PLAN_KINDS.length, Object.keys(PLAN_KIND_LABELS_AR).length);
assert.equal(BACKGROUND_FAMILIES.length, 6);

// 8. What the screen claims about wiring has to match what the pipeline does. All six controls are read by the
//    pipeline now, so every one of them says so on its own face.
assert.equal(CONTROL_WIRING.plan, "wired");
assert.equal(CONTROL_WIRING.template, "wired");
assert.equal(CONTROL_WIRING.background, "wired");
assert.equal(CONTROL_WIRING.publishTimes, "wired");
assert.equal(CONTROL_WIRING.generationLead, "wired");
assert.equal(CONTROL_WIRING.dailyTarget, "wired");

// 9. The page, the route and the migrations are the ones this test is about.
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const route = read("../../src/app/api/admin/video/types/[slug]/route.ts");
const page = read("../../src/app/(ar)/admin/video/types/page.tsx");
assert.match(route, /parseTypeSettingsPatch/, "the route must validate with the shared parser");
assert.match(route, /requireAdminApi\("video\.manage"\)/, "saving a type needs the manage permission");
assert.match(page, /loadTypePanel/, "the page must read the panel through the loader");
assert.match(page, /khatmahUnitRefusalAr/, "the page must say whether the next unit can be filmed");

const khatmahMigration = "supabase/migrations/20261222010000_quran_khatmah_plan.sql";
const typesMigration = "supabase/migrations/20261222011000_studio_type_settings.sql";
for (const path of [khatmahMigration, typesMigration]) {
  assert.ok(existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url))), `${path} must exist`);
}
const typesSql = read(`../../${typesMigration}`);
assert.match(typesSql, /CREATE TABLE IF NOT EXISTS public\.studio_type_settings/);
assert.match(typesSql, /CREATE OR REPLACE VIEW public\.studio_type_panel/);
const khatmahSql = read(`../../${khatmahMigration}`);
assert.match(khatmahSql, /CREATE TABLE IF NOT EXISTS public\.quran_khatmah_units/);
assert.match(khatmahSql, /6236/, "the seed must assert the whole mushaf");

console.log("studio-type-settings: ok");
