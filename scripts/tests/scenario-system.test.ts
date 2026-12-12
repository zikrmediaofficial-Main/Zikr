import assert from "node:assert/strict";
import {
  BRANCH_TEMPLATES,
  SCENARIO_BRANCHES,
  branchCoverage,
  generateScenario,
  type Scenario,
} from "../../src/features/videos/services/scenario-system";

const verse = generateScenario({
  id: "quran:94:5-6",
  branch: "verse",
  register: "quran",
  mood: "calm",
  subject: "patience",
  sourceRef: "quran:94:5-6",
}) as Scenario;

const lifeStory = generateScenario({
  id: "story-1",
  branch: "life-story",
  register: "story",
  mood: "reflective",
  subject: "patience",
  sourceRef: null,
  authorship: "his-own-words",
}) as Scenario;

assert.ok(!("refused" in verse) && !("refused" in lifeStory));

// The templates have to differ, or they are decoration: a verse episode and a life story are not
// the same shape, and the numbers say so.
assert.notEqual(verse.scenes.length, lifeStory.scenes.length);
assert.ok(lifeStory.scenes.length > verse.scenes.length, "a life story is more scenes than a verse video");
assert.ok(verse.scenes.some((s) => s.text === "recited"), "a verse video carries recited text");
assert.ok(!lifeStory.scenes.some((s) => s.text === "recited"), "a life story never carries a recited panel");
assert.ok(lifeStory.scenes.every((s) => s.needs.textArea !== "centre"), "a life story never puts text in the centre panel");
assert.notEqual(verse.totalSeconds, lifeStory.totalSeconds);

// The verse keeps its ayahs in the centre panel, and its opening carries no text at all.
assert.equal(verse.scenes[0].text, "card");
assert.equal(verse.scenes[0].needs.textArea, "none");
assert.ok(verse.scenes.filter((s) => s.text === "recited").every((s) => s.needs.textArea === "centre"));

// Length comes out of the shape, not a target: a dhikr item is one scene and that is the video.
const dhikr = generateScenario({
  id: "dhikr-1",
  branch: "dhikr",
  register: "adhkar",
  mood: "calm",
  subject: "gratitude",
  sourceRef: "adhkar:1",
}) as Scenario;
assert.equal(dhikr.scenes.length, 1);
assert.ok(dhikr.totalSeconds >= 12);

// Source discipline. Scripture without a reference is refused, and an authored story must declare
// what it is, because a lesson in his own words must not read like a hadith.
assert.ok("refused" in generateScenario({ id: "x", branch: "verse", register: "quran", mood: "calm", subject: "patience", sourceRef: null }));
assert.ok("refused" in generateScenario({ id: "y", branch: "life-story", register: "story", mood: "calm", subject: "patience", sourceRef: null }));
assert.ok(
  "refused" in generateScenario({ id: "z", branch: "life-story", register: "story", mood: "calm", subject: "patience", sourceRef: null, authorship: "sourced" }),
  "a story that claims a source must name it",
);
assert.equal(lifeStory.textProvenance, "his own words, labelled as such on screen");
assert.equal(verse.textProvenance, "scripture: quran:94:5-6");

// Every branch has a template, and every template has a shape.
for (const branch of SCENARIO_BRANCHES) {
  const template = BRANCH_TEMPLATES[branch];
  assert.ok(template.beats.length > 0, `${branch} has no beats`);
  assert.ok(template.beats.every((beat) => beat.scenes > 0 && beat.hold.min > 0 && beat.purpose.length > 10));
}

// Coverage is a number per branch, and a thin branch says so instead of being rounded up.
const coverage = branchCoverage({ verse: 6236, hadith: 36370, dua: 50, dhikr: 0, "life-story": 21, article: 175, "kids-story": 65 });
const byBranch = Object.fromEntries(coverage.map((row) => [row.branch, row]));
assert.equal(byBranch.verse.thin, false);
assert.equal(byBranch["life-story"].thin, true);
assert.equal(byBranch.dhikr.content, 0);
assert.match(byBranch.dhikr.note, /cannot generate/);

// The guard says it at generation time: a branch that cannot fill its template without repeating
// scenes warns instead of quietly producing the seventh video that looks like the first.
const crowded = generateScenario(
  { id: "quran:2:1", branch: "verse", register: "quran", mood: "calm", subject: "patience", sourceRef: "quran:2:1" },
  { distinctScenesForRegister: 2 },
);
assert.ok(!("refused" in crowded));
assert.equal(crowded.warnings.length, 1);
assert.equal(crowded.warnings[0].code, "repetition-risk");
assert.match(crowded.warnings[0].detail, /repeats 3/);

// A library with enough scenes produces no warning, so the guard does not cry wolf.
const roomy = generateScenario(
  { id: "quran:2:2", branch: "verse", register: "quran", mood: "calm", subject: "patience", sourceRef: "quran:2:2" },
  { distinctScenesForRegister: 40 },
);
assert.ok(!("refused" in roomy));
assert.deepEqual(roomy.warnings, []);

console.log("scenario-system: verse and life-story templates produce different episodes, and the source discipline refuses what it cannot label");
