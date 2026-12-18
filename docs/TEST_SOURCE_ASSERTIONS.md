# Assertions over source text

Sixty-eight test files assert on the *text of source files* rather than on behaviour: `readFileSync` of a
module and then `includes("...")` against a string of code. There are about 223 such assertions today.

**Why this file exists.** On 2026-12-18 three of them failed in one afternoon, and every one was correct
about its purpose and wrong about its spelling:

- `const maximumReviewedDuration = isLaylProgram ? 120 : isVerifiedHadyEditorial ? 135 : 60` - the guard was
  that the QA duration exception stays scoped per class; adding a quran branch broke the literal, not the rule.
- `const visualsReviewed = technicalQaPassed && ...` - the guard was that the technical QA is a hard
  requirement of the visual check; naming the twelve conditions kept that and broke the literal.
- `isVideoMediaFactsValid(technicalQa.media)` - the guard was that the approval revalidates the media facts;
  passing the snapshot's envelope kept that and broke the literal.

**The rule.** A test that asserts an exact expression asserts that nobody ever improves the thing it
protects. When one of these fires, keep the requirement and drop the spelling: assert that the call is
made, that the constant is one of the conditions, that the fallback is still `60`. Never delete the guard
to get a gate green - that trades a future defect for a present one.

**The list**, so the next time a guard fires you know whether it is the fourth of a known set or a new kind:

| assertions | file |
|---:|---|
| 18 | `scripts/tests/video-purge-contract.test.mjs` |
| 12 | `scripts/tests/layl-program-contract.test.ts` |
| 11 | `scripts/tests/kids-timeout-safety.test.ts` |
| 11 | `scripts/tests/kids-content-visibility.test.ts` |
| 9 | `scripts/tests/native-google-oauth-contract.test.mjs` |
| 7 | `scripts/tests/video-promo-and-prophet-review.test.ts` |
| 7 | `scripts/tests/spiritual-ai-retriever.test.mjs` |
| 6 | `scripts/tests/video-queue-claim.test.ts` |
| 6 | `scripts/tests/video-publishing-backlog-contract.test.mjs` |
| 6 | `scripts/tests/release-gate-contract.test.mjs` |
| 6 | `scripts/tests/kids-game-runtime-contract.test.ts` |
| 5 | `scripts/tests/storage-retention.test.mjs` |
| 5 | `scripts/tests/service-worker-ads-scope.test.ts` |
| 5 | `scripts/tests/production-smoke-contract.test.ts` |
| 5 | `scripts/tests/memorization-evaluation.test.ts` |
| 5 | `scripts/tests/english-content-sync-contract.test.mjs` |
| 5 | `scripts/tests/admin-screen-fixes.test.mjs` |
| 4 | `scripts/tests/video-technical-qa-integration.test.mjs` |
| 4 | `scripts/tests/video-custom-provider-registry.test.ts` |
| 4 | `scripts/tests/social-queue-selection.test.ts` |
| 4 | `scripts/tests/cloudinary-image-validation.test.ts` |
| 3 | `scripts/tests/social-platform-isolation.test.ts` |
| 3 | `scripts/tests/site-audio-upload-contract.test.ts` |
| 3 | `scripts/tests/search-index-contract.test.ts` |
| 3 | `scripts/tests/phase21-games.test.ts` |
| 3 | `scripts/tests/hadith-localization.test.ts` |
| 3 | `scripts/tests/detail-route-cache-contract.test.ts` |
| 3 | `scripts/tests/content-detail-guide-dedup.test.mjs` |
| 2 | `scripts/tests/youtube-search-metadata.test.ts` |
| 2 | `scripts/tests/youtube-oauth-credentials.test.ts` |
| 2 | `scripts/tests/youtube-oauth-actor.test.ts` |
| 2 | `scripts/tests/video-studio-batch-cap.test.mjs` |
| 2 | `scripts/tests/video-media-fallback.test.ts` |
| 2 | `scripts/tests/video-contract.test.ts` |
| 2 | `scripts/tests/upload-library-clip-contract.test.mjs` |
| 2 | `scripts/tests/tiktok-admin-surfaces.test.mjs` |
| 2 | `scripts/tests/route-timing.test.ts` |
| 2 | `scripts/tests/post-commit-audit.test.ts` |
| 2 | `scripts/tests/platform-route-baseline.test.mjs` |
| 2 | `scripts/tests/offline-kids-route-safety.test.mjs` |
| 2 | `scripts/tests/native-audio-platform-assets.test.ts` |
| 2 | `scripts/tests/kids-navigation.test.ts` |
| 2 | `scripts/tests/admin-settings-versioning.test.mjs` |
| 2 | `scripts/tests/admin-role-resolution.test.ts` |
| 2 | `scripts/tests/admin-rbac-rls.test.mjs` |
| 1 | `scripts/tests/video-template-studio.test.ts` |
| 1 | `scripts/tests/video-daily-target-cap.test.ts` |
| 1 | `scripts/tests/translation-queue-recovery.test.ts` |
| 1 | `scripts/tests/tiktok-publish-path.test.ts` |
| 1 | `scripts/tests/source-agent-parser.test.ts` |
| 1 | `scripts/tests/social-kids-catalog-reconciliation.test.ts` |
| 1 | `scripts/tests/social-deletion.test.ts` |
| 1 | `scripts/tests/site-audio-orphan-cleanup.test.mjs` |
| 1 | `scripts/tests/route-fallback-guard-contract.test.ts` |
| 1 | `scripts/tests/quran-english-sync-contract.test.mjs` |
| 1 | `scripts/tests/qa-only-publication-guard.test.ts` |
| 1 | `scripts/tests/push-subscription-ownership.test.ts` |
| 1 | `scripts/tests/proxy-forwards-refreshed-cookies.test.ts` |
| 1 | `scripts/tests/prayer-notification-pagination.test.ts` |
| 1 | `scripts/tests/kids-share-rate-limit.test.ts` |
| 1 | `scripts/tests/kids-game-page-budget.test.ts` |
| 1 | `scripts/tests/delete-cloudinary-assets-contract.test.mjs` |
| 1 | `scripts/tests/content-publishing-contract.test.mjs` |
| 1 | `scripts/tests/app-update-download.test.ts` |
| 1 | `scripts/tests/admin-settings-registry.test.ts` |
| 1 | `scripts/tests/admin-dashboard-visibility.test.ts` |
| 1 | `scripts/tests/admin-console-contract.test.mjs` |
| 1 | `scripts/tests/admin-analytics-completeness.test.ts` |

Regenerate with: count `includes("...")` arguments that look like code (a call, an assignment, a
keyword) in each file under `scripts/tests/`.
