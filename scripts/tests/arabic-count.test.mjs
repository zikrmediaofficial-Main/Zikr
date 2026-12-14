import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";

// The helper is TypeScript and the app is the only thing that compiles it, so the test runs it the way
// node can: type stripping, no build step. What it pins is the arithmetic of Arabic counted nouns,
// which is the whole reason the helper exists: a table of cases where "N + singular" gives the wrong
// answer, and the dual, which no arithmetic over a single plural form can produce.
// The specifier is built at run time rather than written as an import statement: the import checker reads
// every file's text for local imports, and a literal path here is a path it resolves from this directory.
const PROBE = `
const { countLabel, countNoun } = await import(new URL("./src/lib/i18n/arabic-count.ts", "file://" + process.cwd() + "/"));

const forms = { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" };
const accusative = { one: "عنصر واحد", two: "عنصران", few: "عناصر", many: "عنصرًا" };
const cases = [
  [0, "لا نتائج"],
  [1, "نتيجة واحدة"],
  [2, "نتيجتان"],
  [3, "3 نتائج"],
  [10, "10 نتائج"],
  [11, "11 نتيجة"],
  [99, "99 نتيجة"],
  [100, "100 نتيجة"],
  [1234, "1,234 نتيجة"],
];
const rows = cases.map(([n, expected]) => ({ n, expected, actual: countLabel(n, forms) }));

const accusativeRows = [
  { n: 3, expected: "3 عناصر", actual: countLabel(3, accusative) },
  { n: 11, expected: "11 عنصرًا", actual: countLabel(11, accusative) },
];

const nounRows = [
  { n: 0, expected: "نتائج", actual: countNoun(0, forms) },
  { n: 2, expected: "نتيجتان", actual: countNoun(2, forms) },
  { n: 7, expected: "نتائج", actual: countNoun(7, forms) },
  { n: 40, expected: "نتيجة", actual: countNoun(40, forms) },
];

let threw = false;
try {
  countLabel(Number.NaN, forms);
} catch {
  threw = true;
}

console.log(JSON.stringify({ rows, accusativeRows, nounRows, threw, noneOverride: countLabel(0, { ...forms, none: "لا توجد نتائج بعد" }) }));
`;

function runProbe() {
  const output = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", PROBE], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(output.trim().split("\n").pop());
}

test("countLabel gives the Arabic form the number requires, including the dual", () => {
  const { rows } = runProbe();
  for (const row of rows) {
    assert.equal(row.actual, row.expected, `count ${row.n} should read ${row.expected}`);
  }
});

test("the accusative is the many form, so 3-10 stay plural while 11+ take it", () => {
  const { accusativeRows } = runProbe();
  for (const row of accusativeRows) {
    assert.equal(row.actual, row.expected, `count ${row.n} should read ${row.expected}`);
  }
});

test("countNoun returns the noun alone for callers that print their own number", () => {
  const { nounRows } = runProbe();
  for (const row of nounRows) {
    assert.equal(row.actual, row.expected, `count ${row.n} should read ${row.expected}`);
  }
});

test("a count that is not a number throws rather than reading as zero", () => {
  const { threw } = runProbe();
  assert.equal(threw, true, "NaN must throw: an unavailable count is not a zero count");
});

test("zero can be overridden when the screen wants a sentence rather than لا + plural", () => {
  const { noneOverride } = runProbe();
  assert.equal(noneOverride, "لا توجد نتائج بعد");
});
