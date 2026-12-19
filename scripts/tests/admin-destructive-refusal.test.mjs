// Two halves of one defect found by the destructive pass on 2026-12-19.
//
// The dialog offered «حذف» on a published row and promised that the attempt would live in the audit
// log. The server refused it («لا يمكن حذف عنصر منشور. قم بإخفائه أولًا»), the console was replaced
// by an error boundary with a reference number, and nothing was written anywhere: the audit event
// sat after the delete, so a delete the server stopped wrote no row at all.
//
// So: a control that cannot succeed says so before it asks for a confirmation, and a refusal is
// recorded, because an attempted delete that was blocked is the sentence an audit log exists for.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const action = readFileSync("src/app/(admin)/admin/content-actions.ts", "utf8");
const console_ = readFileSync("src/app/(admin)/admin/content/content-console.tsx", "utf8");

assert.match(
  action,
  /catch\s*\(error\)[\s\S]{0,600}content\.delete\.refused/,
  "a refused delete must write its own audit row before the error is rethrown",
);
assert.match(
  action,
  /refusedBecause:/,
  "and the row must say why the server refused it, not only that it did",
);
assert.match(action, /throw error;/, "the refusal is recorded, not softened: the error still reaches the operator");

assert.match(
  console_,
  /disabled=\{item\.published\}/,
  "the delete control is disabled on a published row instead of offering an action the server refuses",
);
assert.match(
  console_,
  /disabledReason="[^"]*أخفه أولًا/,
  "and it says the order on screen rather than making the operator learn it from a failure",
);

console.log("destructive delete: the refusal is visible before it happens and recorded after it does");
