/**
 * Every free-tier remedy is written in the language of the screen that shows it.
 *
 * The admin free-tier page is Arabic, and its remedy column was English: 28 sentences in the
 * middle of an Arabic table, because the file carried `fallback` and `labelAr` but no Arabic
 * remedy. This asserts that each service has one, that it is written in Arabic rather than
 * copied from the English, and that it says something (a service whose remedy is the same
 * sentence in both languages has not been written for its reader).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const registry = JSON.parse(readFileSync("config/free-tier-budget.json", "utf8")) as {
  services: Array<{ id: string; fallback?: string; fallbackAr?: string }>;
};

assert.ok(registry.services.length >= 28, "the registry lost services");

const ARABIC_LETTER = /[\u0621-\u064A]/;

for (const service of registry.services) {
  assert.ok(
    service.fallbackAr && service.fallbackAr.trim().length > 0,
    `${service.id} has no Arabic remedy, so the Arabic admin screen falls back to the English sentence`
  );
  assert.ok(
    ARABIC_LETTER.test(service.fallbackAr!),
    `${service.id} carries a remedy with no Arabic in it`
  );
  assert.notEqual(
    service.fallbackAr,
    service.fallback,
    `${service.id} repeats the English remedy in the Arabic field`
  );
  // A remedy is an instruction. Anything shorter than a phrase is a placeholder.
  assert.ok(
    service.fallbackAr!.trim().split(/\s+/).length >= 4,
    `${service.id}'s Arabic remedy is too short to be an instruction: ${service.fallbackAr}`
  );
}
