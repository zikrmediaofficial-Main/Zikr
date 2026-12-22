import assert from "node:assert/strict";

import {
  hasTikTokScope,
  resolveTikTokPublishAccount,
} from "../../src/features/social/services/tiktok-publish-account";

/**
 * Which TikTok account publishes, proven without posting anything.
 *
 * The product has two TikTok stores and they held two different accounts: the site
 * one linked from the admin panel with `user.info.basic` only, and the creator one
 * linked from the profile with `video.publish`. The publisher used to read the first
 * and refuse, which was correct and useless: it named an account nobody meant.
 *
 * These assertions pin the resolution order, the store each token belongs to, and
 * the refusal that has to name the account and the missing scope.
 */

const siteLoginOnly = {
  refreshToken: "site-token",
  openId: "-0002PveAdWhORYxoJFD3rE-01jbQHUOlnu3",
  displayName: "Muhammed Alaa",
  grantedScopes: ["user.info.basic"],
  connectedBy: "0f0f0f0f-1111-2222-3333-444444444444",
};

const creatorPublishReady = {
  refreshToken: "creator-token",
  openId: "-0002abcDEFghiJKLmnoPQR-01stUVWXyz",
  displayName: "Zikr | ذكر",
  grantedScopes: ["user.info.basic", "video.publish"],
  userId: "0f0f0f0f-1111-2222-3333-444444444444",
};

// 1. The site account publishes when it can, and the token stays with it.
const fromSite = resolveTikTokPublishAccount({
  site: { ...siteLoginOnly, grantedScopes: ["user.info.basic", "video.publish"] },
  creator: creatorPublishReady,
  requiredScope: "video.publish",
});
assert.equal(fromSite.source, "site", "a site account that can publish must be preferred");
assert.equal(fromSite.refreshToken, "site-token", "the site token is the one that was resolved");
assert.equal(fromSite.userId, null, "a site resolution carries no creator id");

// 2. The brand account in the creator store is the one that publishes when the site
//    account cannot. This is the case that exists in production today.
const fromCreator = resolveTikTokPublishAccount({ site: siteLoginOnly, creator: creatorPublishReady, requiredScope: "video.publish" });
assert.equal(fromCreator.source, "creator", "the creator account must be used when the site one cannot publish");
assert.equal(fromCreator.refreshToken, "creator-token", "the creator's token is the one resolved, not the site's");
assert.equal(fromCreator.openId, creatorPublishReady.openId, "the creator's account id is the one that posts");
assert.equal(fromCreator.userId, creatorPublishReady.userId, "the creator row is keyed by its own user id");
assert.equal(fromCreator.connectedBy, creatorPublishReady.userId, "a rotated creator token goes back under the same owner");
assert.ok(hasTikTokScope(fromCreator.grantedScopes, "video.publish"), "the resolved grant must carry video.publish");

// 3. Nothing publishable: the refusal names the account and the scope it lacks.
assert.throws(
  () => resolveTikTokPublishAccount({ site: siteLoginOnly, creator: null, requiredScope: "video.publish" }),
  (error: Error) => {
    assert.match(error.message, /Muhammed Alaa/, "the refusal must name the connected account");
    assert.match(error.message, /video\.publish/, "the refusal must name the missing scope");
    assert.match(error.message, /user\.info\.basic/, "the refusal must say what the account does hold");
    return true;
  },
);

// 4. A creator row without publishing is refused too, and named.
assert.throws(
  () => resolveTikTokPublishAccount({
    site: siteLoginOnly,
    creator: { ...creatorPublishReady, grantedScopes: ["user.info.basic"] },
    requiredScope: "video.publish",
  }),
  (error: Error) => {
    assert.match(error.message, /Zikr \| ذكر/, "the refusal must name the creator account");
    assert.match(error.message, /video\.publish/, "the refusal must name the missing scope");
    return true;
  },
);

// 5. Nothing connected at all says so plainly.
assert.throws(
  () => resolveTikTokPublishAccount({ site: null, creator: null, requiredScope: "video.publish" }),
  /no TikTok account is connected/,
);

// 6. A grant with any other scope is not the grant the flow needs.
assert.equal(hasTikTokScope(["user.info.basic", "video.list"], "video.publish"), false);
assert.equal(hasTikTokScope([], "video.upload"), false);

// 7. The draft flow asks for video.upload, and an account holding only video.publish is
//    not accepted for it. This is the state the product is in until the scope is added.
const publishOnly = { ...creatorPublishReady, grantedScopes: ["user.info.basic", "video.publish"] };
assert.throws(
  () => resolveTikTokPublishAccount({ site: siteLoginOnly, creator: publishOnly, requiredScope: "video.upload" }),
  (error: Error) => {
    assert.match(error.message, /video\.upload/, "the refusal must name the scope the draft flow needs");
    assert.match(error.message, /Zikr \| ذكر/, "the refusal must name the account");
    return true;
  },
);
const uploadReady = resolveTikTokPublishAccount({
  site: siteLoginOnly,
  creator: { ...creatorPublishReady, grantedScopes: ["user.info.basic", "video.publish", "video.upload"] },
  requiredScope: "video.upload",
});
assert.equal(uploadReady.source, "creator");
assert.ok(hasTikTokScope(uploadReady.grantedScopes, "video.upload"));

console.log("tiktok publish account: site preferred, brand creator account resolved, refusal names account and scope");
