#!/usr/bin/env node
/**
 * ZIKR — edge traffic guards.
 *
 * On 2026-12-08 the zikr Worker took 130,959 requests against a 100,000/day free
 * allowance, with 5,509 errors. 83% of that came from one user-agent string and
 * 14% from a scripted crawl; the real app made 132 requests. The allowance ran out
 * on 2026-12-09 at about 01:30 EET and Cloudflare served Error 1027 to every
 * visitor until the quota reset. These rules put the allowance back where it
 * belongs without touching a real visitor.
 *
 * Two phases, because Cloudflare keeps the two kinds of rule apart:
 *   http_request_firewall_custom - the user-agent challenge.
 *   http_ratelimit               - the per-IP rate limit (rate limit rules only).
 *
 * Everything here is reversible in one call:
 *   node scripts/apply-edge-traffic-guards.mjs            (dry run, the default)
 *   node scripts/apply-edge-traffic-guards.mjs --apply
 *   node scripts/apply-edge-traffic-guards.mjs --remove
 *
 * Requires CLOUDFLARE_API_TOKEN with Zone:Read, Zone:Write, Account Rulesets:Read
 * and Account Rulesets:Write. It only touches those two phase entrypoints, and it
 * labels every rule it creates so --remove can find it.
 *
 * CI bypass (2026-12-09). These guards challenge scripted user agents, and the
 * deploy smoke is a headless Chrome from a datacenter IP, so the runner was served
 * the challenge page and the smoke could not tell that from a broken deploy. CI
 * now sends one header, and one skip rule makes the edge ignore this ruleset for a
 * request that carries it:
 *
 *   EDGE_CI_BYPASS_TOKEN=<32-64 lowercase hex> node scripts/apply-edge-traffic-guards.mjs --apply
 *
 * The token lives in exactly two places: the repo secret SMOKE_BYPASS_TOKEN (which
 * the deploy workflow passes to the smoke) and this rule's expression. It is never
 * committed and never printed. The rule skips the challenge ruleset only; the rate
 * limit still applies, and a request without the header is treated as before.
 *
 * Revoke in one step: delete the repo secret and run
 *   node scripts/apply-edge-traffic-guards.mjs --remove
 * then --apply without EDGE_CI_BYPASS_TOKEN (or DELETE the single rule whose
 * description ends in "(x-zikr-ci-smoke)" from the custom ruleset).
 */

const ZONE_ID = process.env.CLOUDFLARE_ZONE_ID || "0911e4e9448d31f2be1a206becf266c6";
const TOKEN = process.env.CLOUDFLARE_API_TOKEN?.trim();
const API = "https://api.cloudflare.com/client/v4";
const TAG = "zikr-edge-traffic-guard";

export const SCRAPER_UA = "Chrome/158.0.0.0";

export const CUSTOM_PHASE = "http_request_firewall_custom";
export const RATELIMIT_PHASE = "http_ratelimit";

export const SCRIPTED_UA_TOKENS = ["HeadlessChrome", "node", "python", "Go-http-client", "curl"];

export const CI_BYPASS_HEADER = "x-zikr-ci-smoke";

// Must stay ahead of the challenge rules: "skip" ends the ruleset for the matching
// request, so a later position would never be reached.
export function ciBypassRule(token) {
  if (!/^[a-f0-9]{32,64}$/.test(token)) {
    throw new Error("EDGE_CI_BYPASS_TOKEN must be 32-64 lowercase hex characters");
  }
  return {
    action: "skip",
    action_parameters: { ruleset: "current" },
    description: `${TAG}: CI deploy smoke bypass (${CI_BYPASS_HEADER})`,
    expression: `(http.request.headers["${CI_BYPASS_HEADER}"][0] eq "${token}")`,
    enabled: true,
  };
}

export function scriptedClientChallengeRule() {
  const clauses = [
    ...SCRIPTED_UA_TOKENS.map((token) => `http.user_agent contains "${token}"`),
    'http.user_agent eq ""',
  ];
  return {
    action: "managed_challenge",
    description: `${TAG}: challenge scripted clients on page paths`,
    expression: `(http.request.method eq "GET" and not starts_with(http.request.uri.path, "/api/") and (${clauses.join(" or ")}))`,
    enabled: true,
  };
}

export function scraperChallengeRule() {
  return {
    action: "managed_challenge",
    description: `${TAG}: challenge the scraped Chrome/158 string`,
    // GET page requests only: the app's own API calls from a browser with this
    // string must never be challenged.
    expression: `(http.user_agent contains "${SCRAPER_UA}" and http.request.method eq "GET")`,
    enabled: true,
  };
}

export function pageRateLimitRule() {
  return {
    // The free plan allows only a block action, a 10 second counting period and a 10
    // second mitigation window here, and this phase's expression language has no header
    // or regex matching, so it cannot single out document requests. The threshold is set
    // where it cannot touch a real page load (a full first load with all its assets is a
    // few dozen requests) while still stopping a client that hammers the site: 200
    // requests in 10 seconds from one IP. /api/ is excluded so the app's own calls are
    // never counted, and the mitigation is 10 seconds, so the worst case for a false
    // positive is one short pause rather than a page that never loads.
    action: "block",
    description: `${TAG}: rate limit page traffic per IP`,
    expression: '(not starts_with(http.request.uri.path, "/api/"))',
    ratelimit: {
      characteristics: ["ip.src", "cf.colo.id"],
      period: 10,
      requests_per_period: 200,
      mitigation_timeout: 10,
    },
    enabled: true,
  };
}

async function api(path, init = {}) {
  const response = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    throw new Error(`${init.method ?? "GET"} ${path} -> HTTP ${response.status}: ${JSON.stringify(body.errors ?? body).slice(0, 400)}`);
  }
  return body.result;
}

async function readEntrypoint(phase) {
  try {
    return await api(`/zones/${ZONE_ID}/rulesets/phases/${phase}/entrypoint`);
  } catch (error) {
    if (String(error.message).includes("404")) return null;
    throw error;
  }
}

export function mergeRules(existingRules, additions) {
  const kept = (existingRules ?? []).filter((rule) => !String(rule.description ?? "").startsWith(TAG));
  return [...kept, ...additions];
}

/**
 * What the zone runs, against what this script would write.
 *
 * The script owns its rules by description prefix and REPLACES every one of them, so applying a
 * stale copy is not a merge - it is an overwrite. On 2026-12-19 that would have undone a live fix
 * (an exemption for /sw.js and the script it imports, made by hand on the zone because the bot
 * rules were blocking our own smoke runs from installing the service worker) and nothing would
 * have said so: the script would have printed "5 existing rule(s) -> 4 after" and looked fine.
 *
 * So it compares first and refuses. A script that cannot run when it is stale is worth more than
 * one that runs correctly today.
 */
export function ruleDifferences(liveRules, desiredRules) {
  const describe = (rule) =>
    [rule.action, rule.expression, rule.description, rule.ratelimit ? JSON.stringify(rule.ratelimit) : ""].join(" | ");
  const live = (liveRules ?? []).map(describe);
  const desired = (desiredRules ?? []).map(describe);
  const differences = [];
  for (const [index, rule] of desired.entries()) {
    if (live[index] === rule) continue;
    differences.push(`rule ${index + 1}\n    script: ${rule}\n    zone:   ${live[index] ?? "(no rule in this position)"}`);
  }
  for (let index = desired.length; index < live.length; index += 1) {
    differences.push(`rule ${index + 1}\n    script: (no rule in this position)\n    zone:   ${live[index]}`);
  }
  return differences;
}

async function main() {
  const mode = process.argv.includes("--apply") ? "apply" : process.argv.includes("--remove") ? "remove" : "dry-run";
  if (!TOKEN) throw new Error("CLOUDFLARE_API_TOKEN is required.");

  const bypassToken = process.env.EDGE_CI_BYPASS_TOKEN?.trim() ?? "";
  if (mode === "apply" && !bypassToken) {
    throw new Error(
      "EDGE_CI_BYPASS_TOKEN is required with --apply: without it the deploy smoke is served the challenge page and cannot verify a release",
    );
  }

  const phases = [
    {
      phase: CUSTOM_PHASE,
      additions:
        mode === "remove"
          ? []
          : [...(bypassToken ? [ciBypassRule(bypassToken)] : []), scraperChallengeRule(), scriptedClientChallengeRule()],
    },
    { phase: RATELIMIT_PHASE, additions: mode === "remove" ? [] : [pageRateLimitRule()] },
  ];

  for (const target of phases) {
    const current = await readEntrypoint(target.phase);
    const existing = current?.rules ?? [];
    const rules = mergeRules(existing, target.additions);
    console.log(`${mode}: ${target.phase}: ${existing.length} existing rule(s) -> ${rules.length} after`);
    for (const rule of rules) console.log(`   - ${rule.action}: ${rule.description}`);

    if (mode === "apply") {
      // Compare against the zone BEFORE writing anything. --remove stays available, because
      // revoking the guard must not depend on this script being up to date with it.
      const differences = ruleDifferences(existing, rules);
      if (differences.length > 0) {
        console.error("");
        console.error(`refusing to apply: ${target.phase} on the zone is not what this script would write.`);
        for (const difference of differences) console.error(`  ${difference}`);
        console.error("");
        console.error("The script owns its rules by description prefix and replaces them, so applying this");
        console.error("copy would overwrite the live rules. Reconcile the two first - either the zone has a");
        console.error("change this script has not caught up with, or the script has a change nobody applied.");
        console.error("Nothing was written.");
        return 1;
      }
    }

    if (mode === "dry-run") continue;
    if (rules.length === 0 && !current) {
      console.log(`   nothing to remove in ${target.phase}`);
      continue;
    }
    const body = { rules };
    const result = current
      ? await api(`/zones/${ZONE_ID}/rulesets/${current.id}`, { method: "PUT", body: JSON.stringify(body) })
      : await api(`/zones/${ZONE_ID}/rulesets/phases/${target.phase}/entrypoint`, { method: "PUT", body: JSON.stringify(body) });
    console.log(`   ${mode} done: ruleset ${result.id} now has ${result.rules?.length ?? 0} rule(s)`);
  }

  if (mode === "dry-run") {
    if (!bypassToken) console.log("note: EDGE_CI_BYPASS_TOKEN is not set, so the CI bypass rule is not in this plan");
    console.log("dry run only; pass --apply to write");
  }
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith("apply-edge-traffic-guards.mjs")) {
  process.exit(await main());
}
