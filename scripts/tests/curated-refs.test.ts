import assert from "node:assert/strict";
import { CURATED_ADHKAR_SOURCES, CURATED_DUA_SOURCES, CURATED_GENERAL_MESSAGES, CURATED_STORY_SOURCES } from "../../src/features/videos/data/curated-content";

// Which curated adhkar entries have been matched to a corpus row, and which are deliberately still
// unmatched. The unmatched list is the important half: each one was checked against the corpus and
// refused for a stated reason, so a later pass cannot quietly point it at the nearest row.

const byId = new Map(CURATED_ADHKAR_SOURCES.map((entry) => [entry.id, entry]));

const verified: Record<string, string> = {
  // «من قال سبحان الله وبحمده في يوم مائة مرة حطت عنه خطاياه» — صحيح
  "curated-adhkar-subhanallah-100": "766d2f3f-12d9-4b56-917e-adf6ce5a94f3",
  // «من نزل منزلا فليقل أعوذ بكلمات الله التامات من شر ما خلق» — صحيح
  "curated-adhkar-audhu-kalimat": "24975bc5-d5bc-40fc-b54f-e3c63b6d8058",
  // «كلمتان خفيفتان على اللسان، ثقيلتان في الميزان» — صحيح، البخاري
  "curated-adhkar-two-light-words": "643428af-54e5-4b33-aa7c-8e5b395365fc",
  // «إني لأستغفر الله وأتوب إليه في اليوم مائة مرة» — حسن صحيح
  "curated-adhkar-istighfar": "72506392-79e2-4791-b848-b64e94661169",
  // «سبحان الله ثلاثا وثلاثين…» بعد الصلاة — صحيح، البخاري 843
  "curated-adhkar-post-prayer": "053cc371-891a-5834-929b-647e820fe07a",
  // «بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء ثلاث مرات» — صحيح
  "curated-adhkar-bismillah-protection": "3320b249-54b5-4da9-bd71-0d1c18f57ada",
  // «من قال لا إله إلا الله وحده لا شريك له… في يوم مائة مرة» — صحيح
  "curated-adhkar-tawhid-100": "5ac1cb55-b4f7-4eb3-ab60-22022faf1718",
  // «إذا انصرف من صلاته استغفر ثلاثا وقال: اللهم أنت السلام…» — صحيح، مسلم
  "curated-adhkar-dhikr-after-salah": "c6693c4f-9cf1-4462-803a-23543f1b415f",
};

// Two mechanisms now decide how an entry is narrated, so each entry is asserted against the union
// rather than against one of them: a `sourceRef` where the entry was matched to a corpus row, a
// `corpus` pointer where the dhikr was rewritten into the bundled adhkar data, or an inline text
// that the render-time guard accepts. What is not allowed is an entry with none of the three.
for (const [id, hadithId] of Object.entries(verified)) {
  const entry = byId.get(id);
  assert.ok(entry, `${id} must still exist`);
  const ref = entry?.sourceRef;
  if (ref) {
    assert.deepEqual(ref, { kind: "hadith", id: hadithId }, `${id} must point at the verified hadith`);
  } else {
    assert.ok(
      entry?.corpus || (entry?.text ?? "").trim().length > 0,
      `${id} has no sourceRef, so it must carry a corpus pointer or the dhikr itself`,
    );
  }
}

// Refused on purpose, with the reason recorded here so nobody re-litigates it by accident:
const refused: Record<string, string> = {
  "curated-adhkar-morning-evening": "the sound rows found (6908, 3390) narrate the evening half only; the entry claims morning and evening, so it needs a row covering both or splitting into two entries",
  "curated-adhkar-dhikr-without-exaggeration": "editorial entry, no dhikr to match",
  "curated-adhkar-counts": "editorial entry, no dhikr to match",
};
for (const id of Object.keys(refused)) {
  const entry = byId.get(id);
  assert.ok(entry, `${id} must still exist`);
  assert.equal(entry?.sourceRef, undefined, `${id} is refused on purpose: ${refused[id]}`);
  assert.ok(
    (entry?.text ?? "").trim().length > 0 || entry?.corpus,
    `${id} was never matched to a row, so it has to carry the dhikr itself or a corpus pointer`,
  );
}

// Every entry carries text the card can draw. For the six that used to be editorial topics the text
// is now the dhikr itself, verbatim from its reference; the paragraphs that described the video live
// in adhkar-editorial-briefs.ts, which the guard refuses by name.
for (const entry of CURATED_ADHKAR_SOURCES) {
  assert.ok(
    entry.text.trim().length > 0 || entry.corpus,
    `${entry.id} must carry a card text, inline or read through its corpus pointer`,
  );
}

console.log("curated refs: eight verified, three refused on purpose, briefs kept.");

// The story group points at spans, not ayahs: a story spans a surah, and a single verse would make a video
// whose caption is true and whose claim is not. Each span was read against the surah at both ends.
const storyById = new Map(CURATED_STORY_SOURCES.map((entry) => [entry.id, entry]));
const spans: Record<string, [number, number, number]> = {
  // 4-18, not 4-100: the entry told one film what it would need ninety-seven verses for, so it now
  // names the episode it narrates (the dream, the well, the false blood, «فصبر جميل») and carries
  // prose read against that span. The pin follows the entry, which is the point of pinning it.
  "curated-story-yusuf": [12, 4, 18],
  "curated-story-musa": [28, 3, 46],
  "curated-story-nuh": [11, 25, 48],
  "curated-story-ayyub": [21, 83, 84],
  "curated-story-maryam": [3, 35, 47],
  "curated-story-people-cave": [18, 9, 26],
  "curated-story-dhul-qarnayn": [18, 83, 98],
};
for (const [id, [surah, fromAyah, toAyah]] of Object.entries(spans)) {
  const entry = storyById.get(id);
  assert.ok(entry, `${id} must still exist`);
  assert.deepEqual(entry?.sourceRef, { kind: "quran-range", surah, fromAyah, toAyah }, `${id} must point at its span`);
}

// Refused because no single span is the story: إبراهيم and بدر each draw on several surahs, and the three
// companion stories are hadith stories whose rows are not matched yet.
const refusedStories: Record<string, string> = {
  "curated-story-ibrahim": "البقرة والأنعام ومريم وإبراهيم at once; one span would be a slice of the story",
  "curated-story-badr": "الأنفال وآل عمران plus hadith; no single span is the story",
  "curated-story-abu-bakr": "hadith story: البخاري 1241 not matched and read yet",
  "curated-story-umar": "hadith story: البخاري 3683 not matched and read yet",
  "curated-story-khalid": "hadith story: البخاري 3757 not matched and read yet",
};
for (const [id, reason] of Object.entries(refusedStories)) {
  const entry = storyById.get(id);
  assert.ok(entry, `${id} must still exist`);
  assert.equal(entry?.sourceRef, undefined, `${id} is refused on purpose: ${reason}`);
}

// The twelve general messages narrate a verse or a hadith now, and the advice moves to the caption.
// The group no longer has a pinned size: a count is the shape kind of guard that breaks when the group
// grows rather than when a rule does, and this one broke exactly that way when general-digital-worship
// needed a script. What has to hold is the rule - every entry points at the text it narrates, and no two
// entries narrate the same verse, because that publishes one film twice under two cards.
const messageById = new Map(CURATED_GENERAL_MESSAGES.map((entry) => [entry.id, entry]));
for (const entry of CURATED_GENERAL_MESSAGES) {
  assert.ok(entry.sourceRef, `${entry.id} must point at the verse or hadith it narrates, not at its advice`);
}
const narrated = CURATED_GENERAL_MESSAGES.map((entry) => JSON.stringify(entry.sourceRef));
assert.equal(new Set(narrated).size, narrated.length, "two general messages must not narrate the same verse or hadith");
// The verse the digital-worship card's own article reads: المنافقون ٩, on being diverted from the
// remembrance of Allah. Pinned so a later pass cannot re-point it at a verse that reads well and is not
// the one the card's source names.
assert.deepEqual(
  messageById.get("curated-message-digital-worship")?.sourceRef,
  { kind: "quran", surah: 63, ayah: 9 },
  "curated-message-digital-worship narrates المنافقون ٩",
);

// The Friday duas point at a duas row whose own source field names the narration: a dua with no source is
// the same defect as a dhikr with no source.
assert.equal(CURATED_DUA_SOURCES.length, 2);
for (const entry of CURATED_DUA_SOURCES) {
  assert.equal(entry.sourceRef?.kind, "dua", `${entry.id} must point at a duas row`);
}

console.log("curated refs: adhkar, story spans, messages and Friday duas all pinned, refusals still refused.");
