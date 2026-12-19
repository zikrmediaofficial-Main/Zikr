import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  AUTOMATION_SWITCH_KEY,
  AUTOMATION_SWITCH_LABEL,
  parseAutomationSwitch,
  readAutomationSwitch,
} from "../../src/features/admin/video-control/automation-switch";
import { getEditableAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

/**
 * The video dashboard's status tile used to read the health of a count query and print it as the state of
 * generation: "متاح" whenever the queue counts could be read, "غير متاح" when the count failed. A tile that
 * says the pipeline is available because a SELECT succeeded is a false statement about the switch, and it is
 * invisible - it only lies on the day the switch is off, which is exactly the day someone looks at it.
 *
 * These assertions hold the tile to the switch itself.
 */

const page = readFileSync(
  fileURLToPath(new URL("../../src/app/(admin)/admin/video/page.tsx", import.meta.url)),
  "utf8",
);

// ---- the mapping -------------------------------------------------------------------------------

const on = readAutomationSwitch({ ok: true, found: true, value: true });
const onString = readAutomationSwitch({ ok: true, found: true, value: "true" });
const off = readAutomationSwitch({ ok: true, found: true, value: false });
const offString = readAutomationSwitch({ ok: true, found: true, value: "FALSE" });
const missing = readAutomationSwitch({ ok: true, found: false });
const unreadable = readAutomationSwitch({ ok: false, reasonAr: "timeout" });
const garbage = readAutomationSwitch({ ok: true, found: true, value: "maybe" });

assert.equal(on.state, "on");
assert.equal(onString.state, "on", "the writer stores the string form, and the tile must read it");
assert.equal(on.valueAr, "مفتوح");
assert.equal(off.state, "off");
assert.equal(offString.state, "off");
assert.equal(off.valueAr, "مقفول");
assert.equal(missing.state, "unset");
assert.equal(garbage.state, "unset");
assert.equal(unreadable.state, "unreadable");

// A fault and a deliberate switch-off must never print the same word: one is a decision, the other is
// something to fix. This is asserted before the words themselves so that breaking it names the rule.
assert.notEqual(missing.valueAr, off.valueAr, "a fault and a deliberate switch-off must not print the same word");
// A missing row stops the worker by policy, so the value slot must say stopped rather than "not set":
// the fact a person acts on is that nothing is generating, not that a setting is untidy.
assert.equal(missing.valueAr, "متوقف");
assert.equal(garbage.valueAr, "متوقف");
assert.equal(missing.tone, "danger");
// Off is a decision, not a fault. Red is kept for the states where something is wrong.
assert.equal(off.tone, "warning");
assert.equal(unreadable.tone, "neutral");

// A failed read must never resolve to a state. This is the whole defect: "could not check" is not "off".
assert.notEqual(unreadable.state, "off");
assert.notEqual(unreadable.state, "on");
assert.notEqual(unreadable.valueAr, off.valueAr);
assert.notEqual(unreadable.valueAr, on.valueAr);
assert.equal(unreadable.valueAr, "غير معروف");

// Off and on must not render the same words, or the tile cannot be read at a glance.
assert.notEqual(on.valueAr, off.valueAr);
assert.notEqual(on.noteAr, off.noteAr);

// Missing and unreadable are different states with different words, because the remedy differs.
assert.notEqual(missing.valueAr, unreadable.valueAr);
assert.notEqual(missing.noteAr, unreadable.noteAr);

// The registry is the one place the key is defined: fail-closed, so a missing row is not "on".
const definition = getEditableAdminSettingDefinition(AUTOMATION_SWITCH_KEY);
assert.ok(definition, "the switch key must still exist in the settings registry");
assert.equal(definition.missingValuePolicy, "fail-closed");
assert.equal(AUTOMATION_SWITCH_LABEL, definition.label, "the tile takes the switch's own label, not a second name");
assert.ok(missing.noteAr.includes("متوقف احترازيًا"), "the missing-row note must say the worker stops");
assert.notEqual(missing.valueAr, off.valueAr, "a fault and a deliberate switch-off must not print the same word");

// ---- the page reads the switch ----------------------------------------------------------------

assert.ok(
  page.includes("readAutomationSwitch"),
  "the dashboard must derive the tile from readAutomationSwitch",
);
assert.ok(
  page.includes(`AUTOMATION_SWITCH_KEY`),
  "the dashboard must read the switch by its registry key",
);
assert.ok(
  page.includes("admin_settings"),
  "the switch lives in admin_settings; the page must read it there",
);
assert.ok(
  !page.includes('videoPending === null ? null : "متاح"'),
  "the tile must not derive its state from whether the queue counts could be read",
);

// ---- one quantity per tile --------------------------------------------------------------------

assert.ok(page.includes("طلبات فشلت"), "failures get their own tile with their own label");
assert.ok(page.includes("قيد الانتظار أو المعالجة الآن"), "the active tile says what its number counts");
assert.ok(page.includes("تحتاج مراجعة"), "the failures tile says what its number means");
assert.ok(
  !page.includes('"يوجد فشل يحتاج مراجعة"'),
  "the failure sentence must not sit under a different count as if it described it",
);

// ---- the banner: approval is not publishing ---------------------------------------------------

assert.ok(page.includes("الاعتماد ليس نشرًا"), "the banner must say approval is not publishing");
assert.ok(
  page.includes('href="/admin/video/control-centre"'),
  "the banner must name where publishing happens, with a link to it",
);
assert.ok(page.includes("مركز التحكم بالنشر"), "the control centre is named by its card name");
assert.ok(page.includes("راجع الطابور"), "the button is labelled for what it does");
assert.ok(
  !page.includes(">اعتماد</Link>"),
  "the button must not be labelled with the act it does not perform",
);
assert.ok(
  page.includes("الطابور لا ينشر شيئًا من تلقاء نفسه"),
  "the no-auto-publish reassurance must be attached to the queue, not to the button",
);

console.log("automation-switch-tile: ok");
