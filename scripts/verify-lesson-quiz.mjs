#!/usr/bin/env node
/**
 * Lesson quiz contract.
 *
 * A lesson's checks are only as good as the text they point at. Every question
 * carries `basis` (a verbatim quote from its own lesson) and `answerKey` (the
 * exact phrase inside that quote that states the answer). This script fails the
 * build when a question stops matching its lesson, when its marked answer is not
 * among its options, or when a set is too thin or too repetitive to teach.
 *
 * Written after two shipped questions were misread as teaching the wrong
 * makhraj: the answers were right, but nothing pinned them to the lesson text.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIR = "content/lessons";
const MIN_QUESTIONS = 5;

const DIACRITICS = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED\u0610-\u0615]/g;
const PUNCTUATION = /[\u060C\u061B\u061F\u066A-\u066D\u00AB\u00BB\u2018\u2019\u201C\u201D]/g;

/** Compare Arabic text without harakat, punctuation, or letter-shape variants. */
export function normalize(value) {
  return String(value ?? "")
    .replace(DIACRITICS, "")
    .replace(PUNCTUATION, " ")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\w\u0600-\u06FF]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function lessonText(lesson) {
  const parts = [lesson.title, lesson.summary, lesson.drill];
  for (const rule of lesson.rules ?? []) parts.push(rule.title, rule.body);
  return normalize(parts.filter(Boolean).join(" "));
}

function checkLesson(file, lesson, fail) {
  const questions = Array.isArray(lesson.questions) ? lesson.questions : [];
  if (questions.length === 0) return; // a lesson may ship without checks
  const where = `${file} ${lesson.id}`;
  if (questions.length < MIN_QUESTIONS) {
    fail(`${where}: ${questions.length} question(s), a quiz needs at least ${MIN_QUESTIONS}`);
  }
  const text = lessonText(lesson);
  const seenQuestion = new Map();
  const seenAnswer = new Map();

  questions.forEach((question, index) => {
    const at = `${where} q${index + 1}`;
    const label = String(question?.q ?? "").trim();
    const options = Array.isArray(question?.options) ? question.options : [];
    const basis = String(question?.basis ?? "").trim();
    const answerKey = String(question?.answerKey ?? "").trim();
    const why = String(question?.why ?? "").trim();

    if (!label) fail(`${at}: empty question text`);
    if (options.length < 2) fail(`${at}: needs at least two options`);
    if (options.some((option) => !String(option ?? "").trim())) fail(`${at}: empty option`);
    const distinct = new Set(options.map(normalize));
    if (distinct.size !== options.length) fail(`${at}: duplicate options`);

    const answer = question?.answer;
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      fail(`${at}: answer index ${JSON.stringify(answer)} is not one of its ${options.length} options`);
      return;
    }
    const correct = options[answer];

    if (!why) fail(`${at}: no explanation`);
    if (!basis) fail(`${at}: no basis quote from the lesson`);
    if (!answerKey) fail(`${at}: no answerKey phrase`);

    if (basis && !text.includes(normalize(basis))) {
      fail(`${at}: basis is not a verbatim quote from this lesson any more -> ${basis.slice(0, 70)}`);
    }
    if (basis && answerKey && !normalize(basis).includes(normalize(answerKey))) {
      fail(`${at}: answerKey "${answerKey}" is not inside its basis quote`);
    }
    if (answerKey) {
      // The rule phrase must sit inside the marked answer, or the explanation
      // must name the marked answer and carry the phrase. Anything else means
      // the marked answer and the lesson text have drifted apart, which is the
      // one failure a reader cannot see: a green tick on the wrong option.
      const key = normalize(answerKey);
      const inOption = normalize(correct).includes(key);
      const inWhy = normalize(why).includes(normalize(correct)) && normalize(why).includes(key);
      if (!inOption && !inWhy) {
        fail(`${at}: marked answer "${correct}" is not backed by the lesson phrase "${answerKey}"`);
      }
    }

    const qKey = normalize(label);
    if (seenQuestion.has(qKey)) fail(`${at}: same question text as q${seenQuestion.get(qKey)}`);
    seenQuestion.set(qKey, index + 1);

    const aKey = normalize(correct);
    if (seenAnswer.has(aKey)) {
      fail(`${at}: same marked answer text as q${seenAnswer.get(aKey)} -> "${correct}"`);
    }
    seenAnswer.set(aKey, index + 1);
  });
}

export function checkTrack(file, track, fail) {
  const lessons = Array.isArray(track?.lessons) ? track.lessons : [];
  if (lessons.length === 0) fail(`${file}: no lessons`);
  const ids = new Set();
  for (const lesson of lessons) {
    if (!lesson?.id) fail(`${file}: a lesson has no id`);
    else if (ids.has(lesson.id)) fail(`${file}: duplicate lesson id ${lesson.id}`);
    else ids.add(lesson.id);
    checkLesson(file, lesson ?? {}, fail);
  }
}

function main() {
  const failures = [];
  const fail = (message) => failures.push(message);
  let files = 0;
  let questions = 0;

  for (const name of readdirSync(DIR).filter((entry) => entry.endsWith(".json")).sort()) {
    const file = join(DIR, name);
    const track = JSON.parse(readFileSync(file, "utf8"));
    files += 1;
    checkTrack(file, track, fail);
    for (const lesson of track.lessons ?? []) questions += (lesson.questions ?? []).length;
  }

  if (failures.length > 0) {
    console.error(`lesson quiz contract: ${failures.length} problem(s)`);
    for (const message of failures) console.error(`  - ${message}`);
    process.exit(1);
  }
  console.log(`lesson quiz contract: ok (${files} files, ${questions} questions)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
