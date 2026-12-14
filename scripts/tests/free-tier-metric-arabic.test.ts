/**
 * The metric under each service name reads in Arabic on the Arabic admin screen.
 *
 * #482 did this for the remedy column; the metric column beside it was still English
 * ("database size", "monthly active users"), which is the same gap one column over. The
 * plan column stays Latin on purpose: "Supabase · Free" is a product identifier, not prose.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const registry = JSON.parse(readFileSync("config/free-tier-budget.json", "utf8")) as {
  services: Array<{ id: string; metric: string; metricAr?: string }>;
};

const ARABIC_LETTER = /[\u0621-\u064A]/;

for (const service of registry.services) {
  assert.ok(service.metricAr?.trim(), `${service.id} has no Arabic metric`);
  assert.ok(ARABIC_LETTER.test(service.metricAr!), `${service.id}'s metric has no Arabic in it`);
  assert.notEqual(service.metricAr, service.metric, `${service.id} repeats the English metric`);
}
