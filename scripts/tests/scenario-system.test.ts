import assert from "node:assert/strict";
import {
  BRANCH_TEMPLATES,
  applyAudioTiming,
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
// One dhikr item plus the end card: the film is complete without padding the item to a length.
assert.equal(dhikr.scenes.length, 2);
assert.equal(dhikr.scenes[0].text, "recited");
assert.equal(dhikr.scenes[1].text, "card");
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
  // Every film ends on the lockup card, in the template, so no family can ship without the mark.
  assert.equal(template.beats[template.beats.length - 1].text, "card", `${branch} does not end on an end card`);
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

// Audio times the film when it exists, and the template's holds stand when it does not.
const planned = generateScenario({ id: "quran:94:5-6", branch: "verse", register: "quran", mood: "calm", subject: "hope", sourceRef: "quran:94:5-6" }) as Scenario;
assert.equal(planned.audioTiming, undefined);
const timed = applyAudioTiming(planned, { kind: "recitation", durationSeconds: 30, assetRef: "quran:94:5-6" });
assert.ok(timed.audioTiming);
const recited = timed.scenes.filter((s) => s.text === "recited");
assert.equal(recited.reduce((t, s) => t + s.holdSeconds, 0), 30, "the recited scenes must sum to the recitation length");
assert.ok(timed.totalSeconds < planned.totalSeconds, "a shorter recitation shortens the film");
assert.ok(timed.scenes.filter((s) => s.text === "card").every((s) => s.holdSeconds === 12 || s.holdSeconds === 17), "cards keep their planned hold");

// A narration times the captions and leaves the recited panels alone.
const life = generateScenario({ id: "s", branch: "life-story", register: "story", mood: "calm", subject: "patience", sourceRef: null, authorship: "his-own-words" }) as Scenario;
const narrated = applyAudioTiming(life, { kind: "narration", durationSeconds: 60, assetRef: null });
const captions = narrated.scenes.filter((s) => s.text === "caption");
assert.equal(captions.reduce((t, s) => t + s.holdSeconds, 0), 60);
assert.equal(narrated.totalSeconds, 60 + 12, "the end card keeps its own hold and is not timed by narration");

// No audio leaves the scenario exactly as the template made it.
assert.deepEqual(applyAudioTiming(planned, null), planned);
