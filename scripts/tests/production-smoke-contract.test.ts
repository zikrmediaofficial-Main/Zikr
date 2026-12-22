import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const smoke = stripComments(readFileSync("scripts/verify-production-smoke.mjs", "utf8"));
const supabaseProductionGate = stripComments(readFileSync("scripts/verify-supabase-production.mjs", "utf8"));
const deploymentReady = stripComments(readFileSync("scripts/verify-cloudflare-deployment-ready.mjs", "utf8"));
const releaseWorkflow = readFileSync(".github/workflows/release-finalization.yml", "utf8");
const articleService = stripComments(readFileSync("src/features/articles/services/articles.ts", "utf8"));
const articlePage = stripComments(readFileSync("src/app/(ar)/library/[slug]/page.tsx", "utf8"));
const duaService = stripComments(readFileSync("src/features/dua/services/dua.ts", "utf8"));
const duaPage = stripComments(readFileSync("src/app/(ar)/dua/[slug]/page.tsx", "utf8"));
const duaLayout = stripComments(readFileSync("src/app/(ar)/dua/[slug]/layout.tsx", "utf8"));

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
  ["A short published dua gets a detail-page production smoke check", 'label: `short published dua detail (${shortDuaSlug})`'],
  ["The short-dua fixture is resolved from the catalog instead of pinned", "const shortDuaSlug = await resolveShortPublishedDuaSlug();"],
  ["An English-locale dua detail check follows the same resolved slug", 'label: `English-locale published dua remains readable (${shortDuaSlug})`'],
  ["Published article detail fallback is covered by production smoke", 'path: "/library/how-to-read-hadith-carefully"'],
];

for (const [description, token] of requiredContracts) {
  assert.ok(smoke.includes(token), description);
}

// A retired row must never be pinned again: migration 20261213120000 folded
// zikr-dua-expansion-14 into -01 and set published=false, which turned both pinned checks
// into 404s and made every release red on content the site was right to stop serving.
assert.ok(
  !smoke.includes('path: "/dua/zikr-dua-expansion-14"') && !smoke.includes('path: "/en/dua/zikr-dua-expansion-14"'),
  "the production smoke must not pin a dua slug the catalog can retire",
);
assert.ok(
  smoke.includes('const url = `${baseUrl}/api/duas`;') && smoke.includes("row.published !== false"),
  "the short-dua fixture must come from the published catalog the site itself serves",
);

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
const browserSmoke = stripComments(readFileSync("scripts/postdeploy-smoke.mjs", "utf8"));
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
const postdeploySmoke = stripComments(readFileSync("scripts/postdeploy-smoke.mjs", "utf8"));
const edgeGuards = stripComments(readFileSync("scripts/apply-edge-traffic-guards.mjs", "utf8"));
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
    postdeploySmoke.includes("lastStatus !== 307"),
  "the signed-out sweep must assert the deliberate /quran/{surah} redirect instead of failing on it",
);
assert.ok(
  postdeploySmoke.includes("redirects to ${expectedRedirect}, which answered") &&
    postdeploySmoke.includes("landing.pathname !== expectedRedirect"),
  "the sweep must follow the expected redirect and require a 200 on that exact same-origin page",
);
// Release 16: the CI bypass header is gone from the smoke and the load check. It never
// bypassed anything: no repository secret named SMOKE_BYPASS_TOKEN existed, so both scripts
// sent an empty header and passed on the browser alone. The assertions below hold the
// removal, so the header cannot come back without the rule that honours it.
assert.ok(
  !postdeploySmoke.includes("SMOKE_BYPASS_TOKEN") && !postdeploySmoke.includes("BYPASS_HEADER"),
  "the smoke must not present a bypass header it cannot honour",
);
assert.ok(
  !deployWorkflow.includes("${{ secrets.SMOKE_BYPASS_TOKEN }}"),
  "the deploy must not pass a bypass secret that has no rule behind it",
);
// What replaced it: a secret that must exist before it is used. The provisioning step and
// the probe are the only two steps that carry it, and each fails by name on an empty value
// instead of sending an empty header.
assert.ok(
  deployWorkflow.includes("ADMIN_HEALTH_TOKEN: ${{ secrets.ADMIN_HEALTH_TOKEN }}"),
  "the deploy must pass the health token to the provisioning step and the probe",
);
const healthTokenSteps = deployWorkflow
  .split("\n      - name: ")
  .filter((block) => block.includes("secrets.ADMIN_HEALTH_TOKEN"))
  .map((block) => block.split("\n")[0].trim())
  .sort();
assert.deepEqual(
  healthTokenSteps,
  ["Provision the admin Worker's service-role key", "Prove the admin Worker can read its data"].sort(),
  "only the provisioning step and the probe may carry the health token",
);
assert.equal(
  deployWorkflow.split('if [ -z "${ADMIN_HEALTH_TOKEN:-}" ]').length - 1,
  2,
  "both steps that use the health token must fail on an empty value before using it",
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

// The sign-in control must be in the served document and painted where a visitor can press it.
// Two ways this check could pass while proving nothing, both measured on 2026-12-18: an assertion
// on getClientRects().length passes the drawer's own auth link while it is laid out off-canvas
// inside a closed <details> (x = -50 on /en), and a challenge page carries no link at all, so a
// refused read has to be reported as a refused read rather than as a missing control.
assert.ok(
  postdeploySmoke.includes("rect.left >= 0 && rect.right <= window.innerWidth"),
  "the no-script sign-in check must require the control inside the viewport, not merely client rects",
);
assert.ok(
  postdeploySmoke.includes("served HTML could not be read"),
  "a refused read of the served HTML must fail as a refused read, never as a page missing the sign-in link",
);
assert.ok(
  postdeploySmoke.includes('href="${href}') && postdeploySmoke.includes('{ route: "/en", href: "/en/auth/login" }'),
  "both locales must be checked, and the link must be found by its href rather than by its label",
);
assert.ok(
  postdeploySmoke.includes("Emulation.setScriptExecutionDisabled"),
  "the sign-in check must run with script disabled: a hydrated page proves nothing about a visitor without JavaScript",
);
// And the smoke must measure the commit the site serves, not the branch it was dispatched from: a
// green run on a commit nobody is running says nothing about visitors.
assert.ok(
  postdeploySmoke.includes("/api/health") &&
    postdeploySmoke.includes("every check below would measure code nobody is running"),
  "the smoke must refuse to check a commit other than the one this run deployed",
);

// The load check told the same lie: it reported "zero 5xx, passed" while every one of
// its 700 burst requests was a 403 challenge page, so the burst never reached the Worker.
const loadCheck = stripComments(readFileSync("scripts/load-check.mjs", "utf8"));
// The zone runs Bot Fight Mode, which cannot be skipped by a header on this plan, so a
// plain fetch burst measures the challenge instead of the app. The burst is a real
// browser now, and it still fails when a route never reached the app; it also names the
// wall it hit: the edge challenge or the Worker.
// And it told a second lie on 2026-12-12: it passed at a 23% failure rate because the
// routes that were failing were detail routes the burst never touches. 950 requests in ten
// minutes came back as Cloudflare 1102 (the Worker over its CPU limit) and the check called
// the deploy green.
assert.ok(
  loadCheck.includes("DETAIL_ROUTES"),
  "the load check must measure the Worker-rendered detail routes, not only the pages the asset layer answers",
);
for (const detailPath of ["/hadith/bukhari/3649", "/en/dua/zikr-dua-quran-002201"]) {
  assert.ok(
    loadCheck.includes(`"${detailPath}"`),
    `the detail routes must include ${detailPath}: those are the routes that invoke the Worker`,
  );
}
assert.ok(
  loadCheck.includes("Cloudflare error code 1102"),
  "a 1102 must be named as the Worker exceeding its CPU limit, not left to read as an application 5xx",
);

// And it failed two deploys in a row for its own burst: run 49167411186 on 74e3cd68 and run
// 49169475197 on 26bac4c8 both failed "Post-deploy load check" while the zone answered 297
// requests with 200 in the same twenty minutes and 18 of the 20 429s came from the runner
// itself. It printed p95 == slowest at 25,119ms on both commits, which is the probe's own
// ceiling and not a latency. A check that fails every deploy cannot report a real failure.
// The verdicts moved into a classifier module so every check that asks the site can share them.
// The contract follows the fact rather than the file it used to live in: the load check must still
// get its answer from a shared classifier, and that classifier must still give the zone's own rate
// limiter a class of its own. Naming the file here would fail on a rename and pass on a check that
// stopped classifying at all.
const loadCheckClassifier = /import\s*\{[^}]+\}\s*from\s*"\.\/lib\/([\w-]+)\.mjs"/.exec(loadCheck);
assert.ok(
  loadCheckClassifier,
  "the load check must take its verdicts from a shared classifier module, not decide them inline",
);
const classifierSource = readFileSync(`scripts/lib/${loadCheckClassifier[1]}.mjs`, "utf8");
assert.ok(
  loadCheck.includes("classify("),
  "the load check must classify what came back before it calls anything a failure",
);
assert.ok(
  classifierSource.includes("RATE_LIMIT_MARKERS"),
  "the classifier must name our own rate limiter's answer as a throttle, not as the edge answering",
);
assert.ok(
  classifierSource.includes('"throttled"'),
  "a 429 from the zone limiter is its own class: neither the site failing nor a pass",
);
assert.match(
  loadCheck,
  /every page load timed out or was throttled/,
  "when nothing was measured the check must fail on that sentence rather than on a number",
);
assert.match(
  loadCheck,
  /p95Ms: ok > 0 \? percentile/,
  "a route with no successful load must not report a p95: a timeout is not a latency",
);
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

// And it failed a deploy on ONE request: run 768 went red on a single 503 from a single page load
// of /settings, and the publisher's step 9 refuses to tick while the last deploy on main is red, so
// publishing stopped over a request the site answered fine a second later. Three things follow, and
// each is asserted separately so breaking one cannot hide behind the others.
assert.match(
  loadCheck,
  /const rounds = Math\.max\(1, flag\("rounds", 2\)\)/,
  "two page loads per route by default: with one, a single 5xx is the whole verdict",
);
assert.match(
  loadCheck,
  /const retryRecord = await loadPage\(tabs\[0\], url\);/,
  "a 5xx must get one more load before it counts: the retry is a real page load, not a flag",
);
assert.match(
  loadCheck,
  /measured = summarise\(\[\.\.\.measured\.records, retryRecord\]\)/,
  "the retry's own result must be merged into the measurement, or the retry changed nothing",
);
assert.ok(
  loadCheck.includes("retriedAfterWorkerFailure"),
  "the retry must be visible in the report",
);
assert.match(
  loadCheck,
  /workerFailures >= 2 \|\| workerFailures === loadCount/,
  "a route is red only when every load failed or two or more did: one 5xx in three loads is a report, not a verdict",
);
assert.ok(
  loadCheck.includes("is reported, not fatal"),
  "the tolerated single failure must say so in words, not only in a count",
);
assert.ok(
  loadCheck.includes("notMeasured") && loadCheck.includes('writeOutput("not-measured"'),
  "a route the probe could not measure is a third state, carried in the output the rollback job reads",
);
assert.ok(
  loadCheck.includes("Network.enable") && loadCheck.includes("Page.navigate"),
  "the burst must still drive the browser itself, now without any bypass header",
);
assert.ok(
  !loadCheck.includes("SMOKE_BYPASS_TOKEN") && !loadCheck.includes("bypassHeaders"),
  "the load check must not present a bypass header it cannot honour",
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

// On 2026-12-19 the post-deploy smoke's health check failed and the report of it crashed with
// "Cannot access 'failures' before initialization": fail() is called in the health block near the
// top of the file, and `const failures = []` was declared eighty lines below it. The one line that
// would have said WHY the run was red was destroyed by the code that existed to print it.
const smokeSource = stripComments(readFileSync("scripts/postdeploy-smoke.mjs", "utf8"));
const failuresDeclared = smokeSource.indexOf("const failures = [];");
// The first CALL, not the `function fail(` declaration and not the word inside a comment.
const firstFailCall = smokeSource.search(/^\s+fail\(/m);
assert.ok(failuresDeclared > 0, "the smoke must declare its failure collector");
assert.ok(firstFailCall > 0, "the smoke must still call fail() somewhere");
assert.ok(
  failuresDeclared < firstFailCall,
  "the failure collector must be declared before anything that can call fail(), or a failure in the health check crashes instead of reporting",
);

// One attempt is not a measurement, and "not yet" is not "wrong". The health read runs seconds
// after the deploy, so it waits inside a deadline and names the three outcomes apart.
assert.ok(
  smokeSource.includes("SMOKE_HEALTH_WAIT_MS"),
  "the smoke's health read must have a stated deadline rather than a single attempt",
);
assert.ok(
  smokeSource.includes("it still had not served this run's commit") &&
    smokeSource.includes("did not answer after"),
  "the smoke must tell an unpropagated deploy apart from a site that did not answer, and say how long it waited",
);
