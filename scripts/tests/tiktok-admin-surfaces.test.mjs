// TikTok is the third account in the admin, and the failure mode this test
// guards is the one the panel already had with Facebook: a platform that exists
// in the copy but is not actually part of the same action, or a number that
// looks measured because a placeholder zero was printed.
//
// Two rules are pinned here:
//   1. TikTok appears on all three surfaces (publishing, analytics, linking)
//      through the same components the other two platforms use, with a connect
//      entry and a disconnect that go through guarded admin routes.
//   2. TikTok is never added to the set of platforms the publisher can deliver.
//      Until an adapter exists, submitting it as a target would either fail the
//      item or be silently dropped, which is exactly the "skipped as a side
//      step" complaint. The UI says "not connected" instead.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SOCIAL_CLIENT = "src/app/(ar)/admin/social/social-client.tsx";
const SOCIAL_ROUTE = "src/app/api/admin/social/route.ts";
const ANALYTICS_DASHBOARD = "src/app/(ar)/admin/analytics/analytics-dashboard.tsx";
const ANALYTICS_PAGE = "src/app/(ar)/admin/analytics/page.tsx";
const PLATFORM_AVAILABILITY = "src/features/social/services/platform-availability.ts";
const TIKTOK_CONNECTION = "src/features/social/services/tiktok-connection.ts";

const read = (path) => readFileSync(path, "utf8");
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const socialClient = read(SOCIAL_CLIENT);
const socialRoute = read(SOCIAL_ROUTE);
const dashboard = read(ANALYTICS_DASHBOARD);
const analyticsPage = read(ANALYTICS_PAGE);
const availability = read(PLATFORM_AVAILABILITY);
const connection = read(TIKTOK_CONNECTION);

// 1. One card component, three providers.
for (const platform of ["YouTube", "Facebook", "TikTok"]) {
  check(
    socialClient.includes(`platform="${platform}"`),
    `${SOCIAL_CLIENT}: the ${platform} connection card is missing`,
  );
}
check(
  (socialClient.match(/<ConnectionCard\b/g) ?? []).length === 3,
  `${SOCIAL_CLIENT}: expected exactly three ConnectionCard usages (YouTube, Facebook, TikTok)`,
);

// 2. Connect and disconnect both exist and go through the guarded surfaces.
check(
  socialClient.includes('window.location.href = "/api/social/tiktok/connect"'),
  `${SOCIAL_CLIENT}: the TikTok connect entry must be /api/social/tiktok/connect`,
);
check(
  socialClient.includes('action: "disconnect_tiktok"'),
  `${SOCIAL_CLIENT}: there is no disconnect action for TikTok`,
);
check(
  socialRoute.includes('action === "disconnect_tiktok"'),
  `${SOCIAL_ROUTE}: the disconnect action is not handled on the server`,
);
check(
  /\[[^\]]*"disconnect_tiktok"[^\]]*\]\.includes\(action\)/.test(socialRoute),
  `${SOCIAL_ROUTE}: disconnecting TikTok must require the publish step-up, like every other publish-affecting action`,
);
check(
  socialRoute.includes('action: "social.tiktok.disconnect"'),
  `${SOCIAL_ROUTE}: disconnecting TikTok is not audited`,
);

// 3. State is read from the credential store, not invented.
check(
  connection.includes("provider=eq.") && connection.includes("TIKTOK_PROVIDER"),
  `${TIKTOK_CONNECTION}: the connection must be read from the credential table by provider`,
);
check(
  socialRoute.includes("readTikTokConnection()"),
  `${SOCIAL_ROUTE}: the panel's health payload must read the TikTok connection`,
);
check(
  socialRoute.includes("tiktokConnectionStatus:"),
  `${SOCIAL_ROUTE}: the health payload does not expose the TikTok state`,
);
for (const field of ["tiktokDisplayName", "tiktokConnectedAt", "tiktokGrantedScopes", "tiktokConnectionMessage"]) {
  check(socialRoute.includes(`${field}:`), `${SOCIAL_ROUTE}: health payload is missing ${field}`);
}

// 4. Analytics: a TikTok card in the same grid, and never a fake zero.
check(
  analyticsPage.includes("readTikTokConnection()") && analyticsPage.includes("tiktok={tiktok}"),
  `${ANALYTICS_PAGE}: the analytics page must pass the TikTok connection to its dashboard`,
);
for (const label of ["متابعو TikTok", "مشاهدات منشورات TikTok"]) {
  check(dashboard.includes(`label: "${label}"`), `${ANALYTICS_DASHBOARD}: missing the ${label} card`);
}
check(
  (dashboard.match(/value: null,\s*\n\s*note:\s*\n?\s*tiktok\.state/g) ?? []).length === 2,
  `${ANALYTICS_DASHBOARD}: both TikTok cards must pass value: null so the shared formatter prints غير متاح instead of 0`,
);

// 5. The publisher still cannot be handed a platform it cannot deliver.
check(
  /new Set<SocialPlatform>\(\["facebook", "facebook_reels", "youtube"\]\)/.test(availability),
  `${PLATFORM_AVAILABILITY}: the deliverable platform set changed; TikTok needs a real adapter before it can be a publish target`,
);
check(
  !/SocialPlatform =\s*[^;]*"tiktok"/.test(availability),
  `${PLATFORM_AVAILABILITY}: TikTok was added to the deliverable platform union before an adapter exists`,
);
check(
  !socialClient.includes('"tiktok", "youtube"') && !socialClient.includes('"youtube", "tiktok"'),
  `${SOCIAL_CLIENT}: TikTok must not be submitted in a target platform list`,
);

assert.deepEqual(failures, [], `tiktok admin surfaces:\n  ${failures.join("\n  ")}`);
console.log("tiktok-admin-surfaces: three surfaces, honest state, no fake publish target");
