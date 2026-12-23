// The admin's social surfaces failed in four specific ways, and this file pins
// the fix for each so it cannot quietly regress:
//
//  1. TikTok existed in the brief and nowhere in the panel. It must appear on
//     all three faces through the same components the other platforms use, with
//     a connect entry and an audited disconnect, and it must never be submitted
//     as a publish target before an adapter exists.
//  2. A row showed one status word for four platforms, so "reached YouTube and
//     failed on Facebook" looked like "failed". Every row now carries a
//     per-platform state strip whose states read by glyph and word, not colour.
//  3. Every delete was a window.confirm whose button said "OK", and three
//     different deletions all read as "delete". One dialog now names the post,
//     the platform and the date, offers only the deletes the row can perform,
//     and says what stays behind.
//  4. A metric we could not read was rendered as an empty slot. If the number is
//     unavailable the field is not rendered at all.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SOCIAL_CLIENT = "src/app/(ar)/admin/social/social-client.tsx";
const SOCIAL_ROUTE = "src/app/api/admin/social/route.ts";
const ANALYTICS_DASHBOARD = "src/app/(ar)/admin/analytics/analytics-dashboard.tsx";
const PLATFORM_AVAILABILITY = "src/features/social/services/platform-availability.ts";
const TIKTOK_CONNECTION = "src/features/social/services/tiktok-connection.ts";
const STATE_STRIP = "src/features/admin/components/platform-state-strip.tsx";
const DELETE_DIALOG = "src/features/admin/components/delete-post-dialog.tsx";

const read = (path) => readFileSync(path, "utf8");
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const socialClient = read(SOCIAL_CLIENT);
const socialRoute = read(SOCIAL_ROUTE);
const dashboard = read(ANALYTICS_DASHBOARD);
const availability = read(PLATFORM_AVAILABILITY);
const connection = read(TIKTOK_CONNECTION);
const stateStrip = read(STATE_STRIP);
const deleteDialog = read(DELETE_DIALOG);

// 1. One surface, three faces.
for (const face of ["publishing", "analytics", "linking"]) {
  check(
    socialClient.includes(`activeView === "${face}"`),
    `${SOCIAL_CLIENT}: the ${face} face is missing`,
  );
}
check(
  !socialClient.includes('"overview"') && !socialClient.includes('activeView === "queue"'),
  `${SOCIAL_CLIENT}: the old four-tab layout is back; the control room has exactly three faces`,
);

// 1b. TikTok on the linking and publishing faces, through the shared components.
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
check(
  socialClient.includes('window.location.href = "/api/admin/social/tiktok/connect"'),
  `${SOCIAL_CLIENT}: the TikTok connect entry must be /api/admin/social/tiktok/connect`,
);
check(
  socialClient.includes('action: "disconnect_tiktok"') && socialRoute.includes('action === "disconnect_tiktok"'),
  `${SOCIAL_CLIENT}/${SOCIAL_ROUTE}: the TikTok disconnect is not wired end to end`,
);
check(
  /\[[^\]]*"disconnect_tiktok"[^\]]*\]\.includes\(action\)/.test(socialRoute),
  `${SOCIAL_ROUTE}: disconnecting TikTok must require the publish step-up`,
);
check(
  socialRoute.includes('action: "social.tiktok.disconnect"'),
  `${SOCIAL_ROUTE}: disconnecting TikTok is not audited`,
);
check(
  connection.includes("provider=eq.") && connection.includes("TIKTOK_PROVIDER") && socialRoute.includes("readTikTokConnection()"),
  `${TIKTOK_CONNECTION}: the TikTok state must be read from the credential table, not invented`,
);
for (const field of ["tiktokConnectionStatus", "tiktokDisplayName", "tiktokConnectedAt", "tiktokGrantedScopes"]) {
  check(socialRoute.includes(`${field}:`), `${SOCIAL_ROUTE}: health payload is missing ${field}`);
}

// 1c. The publisher cannot be handed a platform it cannot deliver. TikTok is a
//     legal target now, so the guard is that the publish path actually calls the
//     adapter, and that the platform stays off until its own flag is set.
check(
  /new Set<SocialPlatform>\(\["facebook", "facebook_reels", "youtube", "tiktok"\]\)/.test(availability),
  `${PLATFORM_AVAILABILITY}: the deliverable platform set changed without updating this guard`,
);
// The publisher now routes every platform through the publish-path verse gate, so the
// TikTok adapter is invoked inside that gate's callback rather than awaited directly.
// The rule is unchanged - the publish path must call the real adapter - so pin the
// call inside the gated dispatch, with the import that proves it is the real adapter.
const publisherSource = read("src/features/social/services/social-publishing.ts");
const gatedDispatch = publisherSource.slice(publisherSource.indexOf("publishRowThroughVerseGate(item,"));
check(
  gatedDispatch.includes("publishTikTokItem(item)") &&
    publisherSource.includes("from \"@/features/social/services/tiktok-publish\""),
  `${SOCIAL_CLIENT}: tiktok is a legal target, so the publisher must call the real adapter`,
);
check(
  availability.includes('SOCIAL_PUBLISH_TIKTOK_ENABLED === "true"'),
  `${PLATFORM_AVAILABILITY}: tiktok must stay disabled until its own env flag is set`,
);

// 2. Per-platform state, readable without colour.
// The queue row and the phone card moved into their own components when the queue was split, so the
// strip is counted across the files that render those two surfaces rather than inside the screen file.
const queueRowView = readFileSync("src/app/(ar)/admin/social/queue-row-view.ts", "utf8");
const queueCards = readFileSync("src/app/(ar)/admin/social/queue-cards.tsx", "utf8");
check(
  [socialClient, queueRowView, queueCards].join("\n").includes("PlatformStateStrip") &&
    ((socialClient + queueRowView + queueCards).match(/<PlatformStateStrip\b/g) ?? []).length >= 2,
  `${SOCIAL_CLIENT}: the queue row and the phone card must both carry the per-platform state strip`,
);
for (const state of ["published", "failed", "pending", "not_attempted", "deferred"]) {
  check(stateStrip.includes(`${state}: {`), `${STATE_STRIP}: the ${state} state is missing`);
}
check(
  /glyph:\s*"[^"]+"[\s\S]*?word:\s*"[^"]+"/.test(stateStrip),
  `${STATE_STRIP}: every state needs a glyph and a word, because colour alone fails for some readers`,
);
check(
  stateStrip.includes("sr-only") && stateStrip.includes("aria-label"),
  `${STATE_STRIP}: the strip must be readable to a screen reader`,
);
check(
  socialClient.includes("أعد محاولة الفاشل") && socialClient.includes("action: \"retry\", ids: [item.id], platforms"),
  `${SOCIAL_CLIENT}: a row cannot retry only the platform that failed`,
);

// 3. One delete dialog, three distinct senses, no bulk delete of published posts.
check(
  socialClient.includes("<DeletePostDialog") && socialClient.includes("deleteOptionsFor("),
  `${SOCIAL_CLIENT}: rows must delete through the dialog, not window.confirm`,
);
for (const option of ['id: "platform"', 'id: "asset"', 'id: "local"']) {
  check(socialClient.includes(option), `${SOCIAL_CLIENT}: the delete dialog is missing the ${option} option`);
}
check(
  deleteDialog.includes("dateText") && deleteDialog.includes("platformText") && deleteDialog.includes("title"),
  `${DELETE_DIALOG}: the confirmation must name the post, the platform and the date`,
);
check(
  deleteDialog.includes("actionLabel") && deleteDialog.includes("remains") && deleteDialog.includes("لا يوجد تراجع"),
  `${DELETE_DIALOG}: the button must say what it does and the dialog must say what stays and that there is no undo`,
);
check(
  deleteDialog.includes("disabledReason") && socialClient.includes("force-ssl"),
  `${DELETE_DIALOG}: a delete the platform API will reject must be disabled with its reason, not offered`,
);
check(
  !socialClient.includes("deletePublished(selectedPublished") && !/delete_all/.test(socialClient),
  `${SOCIAL_CLIENT}: no bulk delete of published posts`,
);

// 4. No labelled empty slots: an unread metric gets no card at all.
check(
  dashboard.includes("availableMetrics") && dashboard.includes("metric.value !== null"),
  `${ANALYTICS_DASHBOARD}: unread metrics must be filtered out instead of rendered as غير متاح`,
);
check(
  !dashboard.includes("متابعو TikTok"),
  `${ANALYTICS_DASHBOARD}: a TikTok card that only says it has no numbers must not be rendered`,
);

// 5. A count the queue has not returned yet is unknown, not zero. The panel
//    used to paint 0 in every tile and chip until /api/admin/social answered, so
//    a slow load read as "nothing is waiting and nothing was published".
check(
  socialClient.includes("value: readiness.queuedEligible") &&
    socialClient.includes("value: readiness.approvalPending") &&
    socialClient.includes("displayValue={countOrPending(tile.value)}"),
  `${SOCIAL_CLIENT}: the readiness tiles must feed their counts through the pending formatter`,
);
check(
  socialClient.includes("const countOrPending = (value: number) =>") &&
    socialClient.includes('loading ? "…" : value.toLocaleString("ar-EG-u-nu-latn")'),
  `${SOCIAL_CLIENT}: counts need one pending formatter so a cold load never prints a zero`,
);
for (const surface of [
  // the readiness tiles render through the shared StatCard now, so the count
  // reaches the pending formatter as the tile's value
  "countOrPending(tile.value)",
  "countOrPending(publishedVideos.length)",
  // The queue tiles take one count each, derived from the items by status, so every status count goes
  // through the same formatter rather than one call per status.
  "count: countOrPending(items.filter(item => item.status === status).length)",
]) {
  check(socialClient.includes(surface), `${SOCIAL_CLIENT}: ${surface} must render the pending state, not a zero`);
}
check(
  !/\{readiness\.queuedEligible\}|\{readiness\.approvalPending\}|\{stats\.published\}|\{stats\.failed\}/.test(socialClient),
  `${SOCIAL_CLIENT}: a raw count is rendered again, so it prints 0 before the response lands`,
);


// 6. The app asks TikTok for exactly what the product does. It used to request
//    video.publish beside the login scope before any TikTok publisher existed,
//    which puts a permission on an app review that no demo can show. The connect
//    flow now asks for the profile scope only, a login-only credential is a
//    complete connection rather than a degraded one, and the publish scopes wait
//    for the publisher that will use them.
const CREDENTIALS = "src/features/social/services/tiktok-oauth-credentials.ts";
const CONNECT_ROUTE = "src/app/api/admin/social/tiktok/connect/route.ts";
const credentials = read(CREDENTIALS);
const connectRoute = read(CONNECT_ROUTE);
check(
  /export const TIKTOK_LOGIN_SCOPES = \["user\.info\.basic"\] as const;/.test(credentials),
  `${CREDENTIALS}: the login scope list must be user.info.basic alone`,
);
check(
  connectRoute.includes("TIKTOK_LOGIN_SCOPES") && !connectRoute.includes("TIKTOK_REQUIRED_SCOPES"),
  `${CONNECT_ROUTE}: the authorize URL must ask for the login scope list, not the publish one`,
);
check(
  /export const TIKTOK_REQUIRED_SCOPES = \["user\.info\.basic"\] as const;/.test(connection),
  `${TIKTOK_CONNECTION}: a credential with the profile scope is a complete connection`,
);
check(
  credentials.includes("missingLogin") && !credentials.includes("did not grant user.info.basic and video.publish"),
  `${CREDENTIALS}: saving a connection must not demand a publish scope the flow never asks for`,
);
// The card names the login scope the link actually asks for, never claims a
// second granted scope, and names the publish scope the grant lacks: a linked
// account without video.publish must not read as a publishing account.
check(
  socialClient.includes("user.info.basic") &&
    !socialClient.includes("الربط يمنح صلاحيتين") &&
    socialClient.includes("video.publish") &&
    socialClient.includes("tiktokPublishReady"),
  `${SOCIAL_CLIENT}: the TikTok card must name the login scope it asks for and the publish scope it lacks`,
);


// 7. The callback saves the credential under the admin who started the flow.
//    It used to write the literal "admin-social-tiktok" into a uuid column, so
//    the first real authorisation ended on "invalid input syntax for type uuid"
//    and the connection was never stored. The admin id now rides inside the
//    signed state, which only the guarded connect route can mint.
const CALLBACK_ROUTE = "src/app/api/social/tiktok/callback/route.ts";
const callbackRoute = read(CALLBACK_ROUTE);
check(
  connectRoute.includes("auth.profile.id") && connectRoute.includes("signState("),
  `${CONNECT_ROUTE}: the admin id must be signed into the state`,
);
check(
  callbackRoute.includes("connectedBy") && !callbackRoute.includes('"admin-social-tiktok"'),
  `${CALLBACK_ROUTE}: the credential must be saved under the admin who started the flow, not a literal string`,
);
check(
  callbackRoute.includes("[0-9a-f]{8}-") && callbackRoute.includes("لم يصل معرّف المدير"),
  `${CALLBACK_ROUTE}: a state without an admin id must be refused with a readable reason`,
);


// 8. A connected card must not say no account is linked. The user-info call
//    asked for fields the login scope does not cover, TikTok rejected it, the
//    display name came back null, and a stored connection rendered as
//    "لا يوجد حساب TikTok مربوط" under a "متصل" state label.
const TIKTOK_OAUTH = "src/features/social/services/tiktok-oauth.ts";
const tiktokOauth = read(TIKTOK_OAUTH);
check(
  tiktokOauth.includes("fields=open_id,display_name") && !tiktokOauth.includes("username,avatar_url"),
  `${TIKTOK_OAUTH}: user info must ask only for the fields user.info.basic covers`,
);
check(
  socialClient.includes('health.tiktokOpenId ? "حساب TikTok مربوط"'),
  `${SOCIAL_CLIENT}: a connection without a display name must still read as connected`,
);

assert.deepEqual(failures, [], `social control room:\n  ${failures.join("\n  ")}`);
console.log("tiktok-admin-surfaces: three faces, per-platform state, one honest delete dialog, no empty slots");
