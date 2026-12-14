import assert from "node:assert/strict";
import { CURATED_ADHKAR_SOURCES } from "../../src/features/videos/data/curated-content";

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

for (const [id, hadithId] of Object.entries(verified)) {
  const entry = byId.get(id);
  assert.ok(entry, `${id} must still exist`);
  assert.deepEqual(entry?.sourceRef, { kind: "hadith", id: hadithId }, `${id} must point at the verified hadith`);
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
}

// Every entry still carries its brief, so the reason it was written is not lost when the ref is added.
for (const entry of CURATED_ADHKAR_SOURCES) assert.ok(entry.text.trim().length > 0, `${entry.id} must keep its brief`);

console.log("curated refs: eight verified, three refused on purpose, briefs kept.");
