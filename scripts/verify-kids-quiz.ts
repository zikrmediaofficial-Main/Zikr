import { readFile } from "node:fs/promises";
import path from "node:path";
import { stripComments } from "./lib/source-code.mjs";

// The files this reads are source: a comment naming a marker is not the marker, so the reads strip
// comments first, with the same offsets and line numbers kept.

const contentPath = path.join(process.cwd(), "src/features/kids/data/content.ts");
const source = stripComments(await readFile(contentPath, "utf8"));

const required = [
  'export type KidsQuizQuestion',
  'quiz_data?: { questions: KidsQuizQuestion[] }',
  'correctAnswer: number',
];

for (const marker of required) {
  if (!source.includes(marker)) throw new Error(`Kids Quiz content contract is missing: ${marker}`);
}

const verifiedPath = path.join(process.cwd(), "src/lib/games/verified-content.ts");
const verified = stripComments(await readFile(verifiedPath, "utf8"));
if (!verified.includes("getVerifiedKidsQuizQuestions")) {
  throw new Error("Verified Kids Quiz adapter is missing.");
}
if (!verified.includes("isQuestion")) {
  throw new Error("Kids Quiz question validation is missing.");
}

const componentPath = path.join(process.cwd(), "src/features/kids/components/games/kids-learning-games.tsx");
const component = stripComments(await readFile(componentPath, "utf8"));
for (const marker of ["feedback", "onResult", "getVerifiedKidsQuizQuestions", "question.correctAnswer"]) {
  if (!component.includes(marker)) throw new Error(`ZIKR Quiz runtime contract is missing: ${marker}`);
}

console.log("ZIKR Quiz check passed: verified content adapter + dedicated feedback runtime are present.");
