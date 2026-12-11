import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const smoke = readFileSync("scripts/verify-production-smoke.mjs", "utf8");
const supabaseProductionGate = readFileSync("scripts/verify-supabase-production.mjs", "utf8");
const deploymentReady = readFileSync("scripts/verify-cloudflare-deployment-ready.mjs", "utf8");
const releaseWorkflow = readFileSync(".github/workflows/release-finalization.yml", "utf8");
const articleService = readFileSync("src/features/articles/services/articles.ts", "utf8");
const articlePage = readFileSync("src/app/(ar)/articles/[slug]/page.tsx", "utf8");
const duaService = readFileSync("src/features/dua/services/dua.ts", "utf8");
const duaPage = readFileSync("src/app/(ar)/dua/[slug]/page.tsx", "utf8");
const duaLayout = readFileSync("src/app/(ar)/dua/[slug]/layout.tsx", "utf8");

const requiredContracts = [
  ["Quran main route must validate the surah catalog", 'expectedContent: /الفاتحة.*الناس/'],
  ["Kids games catalogue smoke must validate its server-rendered title", 'expected: /<title[^>]*>[^<]*الألعاب[^<]*<\\/title>/i'],
  ["Individual game APIs must validate real game entries", 'path: `/api/kids/content/${slug}`'],
  ["Streamed-page smoke must inspect every non-loading main block", 'return renderedMainTexts.join(" ")'],
  ["Kids video library must receive a production smoke check", 'path: "/kids/videos"'],
  ["Kids video smoke must validate the rendered child-library heading", '/قصص فيديو مخصصة للأطفال|Stories made for young viewers/i'],
  ["Canonical Quran catalog API must be checked", 'path: "/api/quran/surahs"'],
  ["The API must validate all 114 ordered surahs", "payload.length === 114"],
  ["The final Quran surah must be present", "payload[113]?.id === 114"],
  ["The Arabic loading shell must not count as completed content", "جاري تحميل المحتوى القرآني"],
  ["Rendered body content must be validated separately", "check.expectedContent && !check.expectedContent.test(extractText(body))"],
  ["A short published dua gets a detail-page production smoke check", 'path: "/dua/zikr-dua-expansion-14"'],
  ["Published article detail fallback is covered by production smoke", 'path: "/articles/how-to-read-hadith-carefully"'],
];

for (const [description, token] of requiredContracts) {
  assert.ok(smoke.includes(token), description);
}

assert.ok(
  smoke.includes('const configuredIosAppId = process.env.IOS_ASSOCIATED_DOMAIN_APP_ID?.trim() ?? "";'),
  "production smoke must read the Apple App ID supplied by the controlled release environment",
);
assert.ok(
  smoke.includes("...(configuredIosAppId") && smoke.includes("appIds.includes(configuredIosAppId) && webCredentials.includes(configuredIosAppId)"),
  "iOS association must be validated against the exact configured Apple Team ID and bundle ID only when configured",
);
assert.ok(
  smoke.includes('path: "/.well-known/assetlinks.json"'),
  "Android App Links signing association must remain part of every production smoke run",
);
assert.ok(
  smoke.includes("WARN iOS Universal Links check skipped") && smoke.includes("optional Apple Team ID"),
  "a web-only release must clearly report the intentionally unavailable optional iOS association",
);
assert.ok(
  releaseWorkflow.includes("IOS_ASSOCIATED_DOMAIN_APP_ID={app_id}"),
  "the controlled release must pass the validated production Apple App ID into the smoke-test environment",
);

const contentFallbackContracts = [
  [articleService, "const arabicSource = mapRow(row, \"ar\")", "English article requests fall back to the published Arabic source"],
  [articleService, "contentLocale: locale", "Article adapters preserve the actual returned content language"],
  [articlePage, "article.contentLocale === \"ar\"", "Article detail explains when Arabic fallback is shown"],
  [duaService, "function resolveDuaLocale", "Dua service resolves a complete available language"],
  [duaService, "contentLocale: \"ar\"", "Dua service records the Arabic fallback language"],
  [duaPage, "const MIN_PUBLIC_DUA_CHARS = 10", "A valid short dua is not rejected by the old 80-character threshold"],
  [duaPage, "dua.contentLocale === \"ar\"", "Dua detail explains when Arabic fallback is shown"],
];
for (const [source, token, description] of contentFallbackContracts) {
  assert.ok(source.includes(token), description);
}
assert.ok(!duaLayout.includes("generateMetadata"), "Dua layout must not issue a duplicate metadata database request");
assert.ok(
  !supabaseProductionGate.includes('method: "POST"'),
  "production Supabase health checks must not mutate rate-limit state",
);
assert.ok(
  supabaseProductionGate.includes('method: "GET"'),
  "production Supabase health checks must use explicit read-only GET requests",
);
assert.ok(
  !supabaseProductionGate.includes("/rest/v1/rpc/consume_admin_rate_limit"),
  "the mutating rate-limit RPC must be tested locally, never invoked by production smoke",
);
assert.ok(
  supabaseProductionGate.includes("/rest/v1/admin_rate_limits?select=actor_id&limit=0"),
  "the production gate may verify the admin rate-limit schema using a read-only GET",
);

assert.ok(deploymentReady.includes("/api/health"), "readiness must read the commit the Worker itself serves");
assert.ok(!deploymentReady.includes('annotations?.["workers/tag"]'), "readiness must not depend on a deployment tag the public Worker deploy cannot set");
assert.ok(deploymentReady.includes("expectedCommitSha"), "readiness must compare the served commit with the approved commit");
assert.ok(deploymentReady.includes("full 40-character lowercase hex commit SHA"), "readiness must refuse an abbreviated commit id");
assert.ok(releaseWorkflow.includes("EXPECTED_COMMIT_SHA:"), "release workflow must pass the approved commit into the readiness gate");
assert.ok(releaseWorkflow.includes("EXPECTED_SITE_URL:"), "release workflow must pass the live site URL into the readiness gate");
assert.ok(smoke.includes("process.env.DEPLOYMENT_URL?.trim()"), "production smoke must prefer the exact deployment URL over a generic SITE_URL");
assert.ok(smoke.includes("response.url || url"), "production smoke must inspect the final URL after redirects");
assert.ok(smoke.includes("allowedOrigins.has(finalUrl.origin)"), "production smoke must reject redirects outside the verified deployment/canonical origins");

// A signed-in browser sweep that lands on an auth page has no drawer trigger, and the old
// message blamed the header for it. The smoke now proves the session held before it judges the
// header, and its failure text carries the path, the header and the button count.
const browserSmoke = readFileSync("scripts/postdeploy-smoke.mjs", "utf8");
assert.ok(
  browserSmoke.includes('value.path.startsWith("/auth")'),
  "the browser smoke must prove the signed-in session held before judging the header",
);
assert.ok(
  browserSmoke.includes("the smoke's own session did not hold"),
  "a session that did not hold must fail with its own message, not as a missing drawer trigger",
);
assert.ok(
  browserSmoke.includes("path ${value.path}, header ${value.headerPresent"),
  "the drawer failure must report the path, whether the header rendered, and the button count",
);
assert.ok(
  browserSmoke.includes("path: location.pathname"),
  "the browser smoke must read the final pathname it actually landed on",
);

console.log(`Production smoke contract passed: ${requiredContracts.length + contentFallbackContracts.length + 1} assertions.`);

// ---------------------------------------------------------------- post-deploy smoke
// On 2026-12-09 the signed-out sweep failed only on status >= 500, so a 403 edge
// challenge page counted as a healthy deploy while the browser half of the same
// smoke could not find the app at all. These assertions keep the gate honest about
// what "the site answered" means, and keep the CI bypass from being disarmed.
const postdeploySmoke = readFileSync("scripts/postdeploy-smoke.mjs", "utf8");
const edgeGuards = readFileSync("scripts/apply-edge-traffic-guards.mjs", "utf8");
const deployWorkflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

assert.ok(
  !postdeploySmoke.includes("lastStatus < 500") && postdeploySmoke.includes("if (lastStatus !== 200)"),
  "the signed-out sweep must treat any answer other than 200 as a failure, not only 5xx: a 403 challenge page used to pass",
);
assert.ok(
  postdeploySmoke.includes("if (documentStatus !== 200)"),
  "the browser sweep must treat any document answer other than 200 as a failure",
);
// Release 16: the sweep failed on "/quran/2 answered 308 to a signed-out visitor on every
// retry". That redirect is deliberate: next.config.ts sends /quran/{surah} to the Mushaf
// page that starts the surah, because the retired surah reader cost a full SSR pass on the
// Worker per hit. The sweep must expect it, and still require a real page behind it.
assert.ok(
  postdeploySmoke.includes("EXPECTED_REDIRECTS") &&
    postdeploySmoke.includes('"/quran/2": "/mushaf/2"') &&
    postdeploySmoke.includes("lastStatus !== 308"),
  "the signed-out sweep must assert the deliberate /quran/{surah} permanent redirect instead of failing on it",
);
assert.ok(
  postdeploySmoke.includes("redirects to ${expectedRedirect}, which answered") &&
    postdeploySmoke.includes("landing.pathname !== expectedRedirect"),
  "the sweep must follow the expected redirect and require a 200 on that exact same-origin page",
);
assert.ok(
  postdeploySmoke.includes('const BYPASS_HEADER = "x-zikr-ci-smoke"') &&
    postdeploySmoke.includes("Network.setExtraHTTPHeaders") &&
    postdeploySmoke.includes("headers: bypassHeaders"),
  "the smoke must present the CI bypass header on both its fetch and its browser requests",
);
assert.ok(
  postdeploySmoke.includes("SMOKE_BYPASS_TOKEN") && !postdeploySmoke.includes("${bypassToken}"),
  "the smoke must read the CI bypass secret from the environment and never print its value",
);
assert.ok(
  deployWorkflow.includes("SMOKE_BYPASS_TOKEN: ${{ secrets.SMOKE_BYPASS_TOKEN }}"),
  "the deploy smoke must receive the CI bypass secret",
);
assert.ok(
  edgeGuards.includes('action: "skip"') &&
    edgeGuards.includes('action_parameters: { ruleset: "current" }') &&
    edgeGuards.includes("EDGE_CI_BYPASS_TOKEN"),
  "the edge guard must carry a header-gated skip rule built from a token supplied at apply time, so CI can reach the site without disarming the challenge",
);
assert.ok(
  !edgeGuards.includes("x-zikr-ci-smoke: ") && /\^\[a-f0-9\]\{32,64\}\$/.test(edgeGuards),
  "the CI bypass token must be validated as random hex and never hard-coded in the repository",
);
assert.ok(
  postdeploySmoke.includes('res.headers.get("cf-mitigated")'),
  "a challenged response must be named as such in the smoke failure, so the next reader is not sent hunting for an app bug",
);

// The load check told the same lie: it reported "zero 5xx, passed" while every one of
// its 700 burst requests was a 403 challenge page, so the burst never reached the Worker.
const loadCheck = readFileSync("scripts/load-check.mjs", "utf8");
// The zone runs Bot Fight Mode, which cannot be skipped by a header on this plan, so a
// plain fetch burst measures the challenge instead of the app. The burst is a real
// browser now, and it still fails when a route never reached the app; it also names the
// wall it hit: the edge challenge or the Worker.
assert.ok(
  loadCheck.includes("no page load reached the app in"),
  "the load check must fail when a route answered no 2xx/3xx at all: a challenge page must never pass as load capacity",
);
assert.ok(
  loadCheck.includes("Page.navigate") && loadCheck.includes('"--headless=new"'),
  "the load check must drive a real browser: a scripted fetch is challenged at the edge before it reaches the Worker",
);
assert.ok(
  loadCheck.includes("the edge challenge answered") && loadCheck.includes("5xx from the Worker"),
  "the load check must name the wall it hit: the edge challenge or the Worker",
);
assert.ok(
  loadCheck.includes("SMOKE_BYPASS_TOKEN") && loadCheck.includes("headers: bypassHeaders"),
  "the load check must present the CI bypass header so its burst reaches the Worker",
);
// Release 15: 54 of 60 page loads reached the Worker, and the route that failed was not
// load. /profile is auth-gated, so the Worker answers 307 to the public domain's login
// page and the browser follows it into the challenge. The burst must measure the page a
// signed-out visitor lands on, and assert that redirect on the Worker host instead of
// following it, so the route keeps an assertion instead of disappearing from the burst.
assert.ok(
  loadCheck.includes('\"/auth/login?next=%2Fprofile\"'),
  "the burst must measure the signed-out landing page, because following the auth redirect leaves the Worker for the domain where the challenge lives",
);
assert.ok(
  loadCheck.includes('{ from: \"/profile\", to:') &&
    loadCheck.includes('redirect: \"manual\"') &&
    loadCheck.includes("a signed-out visit must redirect to"),
  "the load check must assert the signed-out redirect against the Worker host without following it: the target is the challenged public domain",
);
// The admin data probe answers only to this token, and the step that provisions it is the
// one that hands it to the Worker, so by release 16 four steps carry the same secret. The
// set is named rather than counted: a step that starts using the secret has to say so here,
// and a step that quietly loses it fails by name instead of by an off-by-one count.
const bypassConsumers = deployWorkflow
  .split("\n      - name: ")
  .filter((block) => block.includes("SMOKE_BYPASS_TOKEN: ${{ secrets.SMOKE_BYPASS_TOKEN }}"))
  .map((block) => block.split("\n")[0].trim())
  .sort();
assert.deepEqual(
  bypassConsumers,
  [
    "Post-deploy load check",
    "Post-deploy smoke (390px, signed out + signed in)",
    "Provision the admin Worker's service-role key",
    "Prove the admin Worker can read its data",
  ].sort(),
  "the load check, the smoke, the admin data probe and the step that provisions it are the only steps that receive the CI bypass secret",
);
