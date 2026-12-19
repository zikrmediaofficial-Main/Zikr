import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const library = read("src/app/(admin)/admin/library/page.tsx");
const queues = read("src/app/(admin)/admin/queues/page.tsx");
const knowledge = read("src/features/admin/services/knowledge.ts");
const contentPage = read("src/app/(admin)/admin/content/page.tsx");
const contentService = read("src/features/admin/services/content.ts");
const knowledgePage = read("src/app/(admin)/admin/knowledge/page.tsx");
const videos = read("src/app/(ar)/videos/page.tsx");
const facebookPosts = read("src/features/social/services/facebook-public-posts.ts");
const mediaRoute = read("src/app/api/admin/media/route.ts");
const mediaClient = read("src/app/(admin)/admin/media/media-client.tsx");

// Sources is a panel on the studio page now; the inventory contract moved with it.
const videoSourcesPage = read("src/features/admin/video-studio/panels/sources-panel.tsx");
const videoSourcesLogo = read("src/features/admin/video-sources/components/source-logo.tsx");
const youtubeSocialClient = read("src/app/(admin)/admin/social/social-client.tsx");
const videoRequestApi = read("src/app/api/admin/videos/route.ts");
const templateStudioClient = read("src/features/admin/video-templates/components/template-studio-client.tsx");
assert.match(videoSourcesPage, /content_agent_sources/);
assert.match(videoSourcesPage, /safeEndpointLabel/);
assert.match(videoSourcesPage, /source_type/);
assert.match(videoSourcesLogo, /onError/);
assert.match(youtubeSocialClient, /youtubeLastCheckedAt/);
assert.match(youtubeSocialClient, /youtubeReadSource/);
assert.match(youtubeSocialClient, /youtubeUploadReady/);
assert.match(videoRequestApi, /resolveCloudinaryVideoPoster/);

const migration = read("supabase/migrations/20261110085520_add_hadith_chapter.sql");

assert.ok(
  library.includes(".in('review_status', ['editorial_review', 'scholarly_review'])"),
  "Library review metric must be an exact count limited to editorial/scholarly review states",
);
assert.ok(queues.includes('"completed", "retry_wait", "failed"'), "Video queue must expose completed jobs");
assert.ok(queues.includes('"generated", "approved", "published", "completed"'), "Translation queue must expose generated and approved jobs");
assert.ok(queues.includes('"published", "partial", "failed"'), "Social queue must expose successful publications");
assert.ok(knowledge.includes("readAdminRows<KnowledgeBook>"), "Knowledge books must use the protected admin read path");
assert.ok(knowledge.includes("chapter,grade_ar"), "Knowledge hadith query must match the migrated schema");
// The hub now passes a cache policy alongside the limit; the confirmed-posts read is the point.
assert.match(videos, /getFacebookPublishedPosts\(6[,)]/, "Video hub must read confirmed Facebook posts");
assert.ok(!videos.includes("facebook.com/plugins/page.php"), "Video hub must not depend on the broken Facebook Page Plugin iframe");
assert.ok(facebookPosts.includes('delivery?.ok === true'), "Only successful Facebook delivery ledger rows may be shown");
assert.ok(facebookPosts.includes("remoteId"), "Published Facebook cards must link to a confirmed remote post ID");
assert.ok(facebookPosts.includes("isGeneralAudienceVideoMetadata(row.metadata)"), "The general video hub must exclude Kids and unknown-audience Facebook posts");
assert.ok(facebookPosts.includes("metadata->>audience.eq.general"), "The public Facebook query must select only legacy/general-audience posts");
assert.ok(facebookPosts.includes("isSocialPlatformDeletionCurrent(deletion, remoteId, row.published_at)"), "The public video hub must hide Facebook posts only when the matching remote delivery is confirmed deleted");
assert.match(migration, /add column if not exists chapter text/i);
assert.equal(mediaRoute.split("runPostCommitAudit(").length - 1, 2, "Media create/update must report post-commit audit outcomes");
assert.ok(mediaRoute.includes("{ asset, auditRecorded }"), "Media upload response must expose audit recording status");
assert.ok(mediaRoute.includes("{ ok: true, auditRecorded }"), "Media update response must expose audit recording status");
assert.ok(mediaClient.includes("payload.auditRecorded === false"), "Media UI must surface audit failures without inviting a duplicate mutation");
assert.ok(mediaClient.includes("لا تعِد رفعه") && mediaClient.includes("لا تكرر الإجراء"), "Media UI must tell admins not to retry a committed mutation when audit logging fails");
assert.ok(mediaClient.includes("value={license} maxLength={120}"), "Media license input must match the API's 120-character limit");

assert.ok(library.includes("hasAdminPermission(adminProfile.role, 'knowledge.manage')"), "Library page must derive review-status capability from the admin role");
assert.ok(library.includes("hasAdminPermission(adminProfile.role, 'content.publish')"), "Library page must derive publish capability from the admin role");
assert.ok(library.includes("hasAdminPermission(adminProfile.role, 'content.delete')"), "Library page must derive delete capability from the admin role");
assert.ok(library.includes("{canSetReviewStatus && <form"), "Review-status form must render only for roles that may run it");
// The publish control is a button that opens a confirm carrying the source, not a form in the cell, so the
// shape changed while the guard did not: it still renders only for a role that may publish.
assert.ok(library.includes("{canPublish && !item.published && <LibraryPublishConfirm"), "Publish control must render only for roles that may run it");
assert.ok(library.includes("action={mutate}"), "Publish confirm must submit the page's own server action");
assert.ok(library.includes("{canPublish && item.published && <form"), "Unpublish form must render only for roles that may run it");
// The delete control is now the shared destructive-action dialog rather than a bare form, so the
// shape changed while the guard did not: it still renders only for a role that may run it, and it
// still submits the page's own server action.
assert.ok(library.includes("{canDelete && <AdminDestructiveAction action={mutate}"), "Delete control must render only for roles that may run it");
assert.ok(library.includes("تظهر لك فقط الإجراءات التي تسمح بها صلاحيات دورك"), "Library page must explain that hidden actions are role-gated");
assert.ok(contentService.includes("getManagedContentCounts"), "Content service must expose exact inventory counts");
assert.ok(contentService.split("count: \"exact\"").length - 1 >= 2 || contentService.split("count: 'exact'").length - 1 >= 2, "Content counts must use exact head counts");
assert.ok(contentPage.includes("getManagedContentCounts"), "Content page must read the exact inventory counts");
assert.ok(contentPage.includes("عدد دقيق لكامل الجرد"), "Content total card must say the count is exact");
assert.ok(contentPage.includes("أحدث 20 عنصرًا من كل نوع"), "Content list must disclose the 20-per-type sample");
assert.ok(!contentPage.includes("content.length : \"غير متاح\"") && !contentPage.includes("content.length - publishedCount"), "Content cards must not present the sample size as the inventory total");
assert.ok(library.includes(".in('review_status', ['editorial_review', 'scholarly_review'])"), "Library review counter must be an exact count, not a sample tally");
assert.ok(library.includes("أحدث 100 مادة تحديثًا"), "Library table must disclose the 100-row sample");
assert.ok(library.includes("libraryTotalResult.count ?? 0 : 'غير متاح'"), "Library total card must read the exact inventory count, not the sample size");
assert.ok(knowledge.includes("KnowledgeHadithFilter"), "Knowledge service must accept a hadith search filter");
assert.ok(knowledge.includes("or=(text_ar.ilike."), "Hadith list must support server-side search");
assert.ok(knowledge.includes("offset="), "Hadith list must paginate server-side with an offset");
assert.ok(knowledge.includes("hadithSearch"), "Knowledge data must expose the hadith search state");
assert.ok(!knowledge.includes("limit=12\""), "Hadith list must no longer be a fixed latest-12 sample");
assert.ok(knowledgePage.includes("hpage"), "Knowledge page must read the hadith page param");
assert.ok(knowledgePage.includes("بحث في النص أو الراوي أو الباب"), "Knowledge page must render the hadith search form");


assert.ok(library.includes(".range(rangeFrom, rangeTo)"), "Library table must paginate server-side with a range");
assert.ok(library.includes("title_ar.ilike."), "Library table must support server-side search");
assert.ok(library.includes("pageSize = 50"), "Library page size must be fixed and documented");
assert.ok(library.includes("filteredCountQuery"), "Library must count the filtered result set exactly");
assert.ok(!library.includes(".limit(100)"), "Library table must no longer cap the list at 100 without pagination");
assert.ok(templateStudioClient.includes("useCallback((ar: string, en: string)"), "Template studio translator must be a memoized callback so hook dependencies stay honest");
assert.ok(!templateStudioClient.includes("const t = (ar: string, en: string) =>"), "Template studio translator must not be re-created per render inside hook closures");
const stepUpRunbook = read("docs/admin/STEP_UP_MFA_RUNBOOK.md");
assert.ok(stepUpRunbook.includes("requireAdminStepUp"), "Step-up runbook must name the page guard");
assert.ok(stepUpRunbook.includes("requireAdminStepUpApi"), "Step-up runbook must name the API guard");
assert.ok(stepUpRunbook.includes("require_mfa_for_destructive"), "Step-up runbook must document the policy switch");
assert.ok(stepUpRunbook.includes("fail closed") || stepUpRunbook.includes("fails closed"), "Step-up runbook must document fail-closed behavior");
assert.ok(stepUpRunbook.includes("step_up_required"), "Step-up runbook must document the client signal");
assert.ok(queues.includes("exactStatusCounts"), "Queue counters must use exact per-status counts");
assert.ok(queues.includes("supabaseServerAdminCount"), "Queue page must read exact counts from the admin count helper");
assert.ok(queues.includes("العدادات من عينة آخر"), "Queue page must label counters that fall back to the sample");
assert.ok(videoRequestApi.includes("supabaseServerAdminCount('video_generation_requests')"), "Video requests API must return an exact total");
assert.ok(videoRequestApi.includes("searchParams.get('limit')") && videoRequestApi.includes("searchParams.get('offset')"), "Video requests API must accept limit/offset");
const videoRequestsClient = read("src/features/admin/video-requests/components/admin-video-requests-client.tsx");
assert.ok(videoRequestsClient.includes("offset=${safePage * PAGE_SIZE}"), "Video requests client must page through the API");
assert.ok(videoRequestsClient.includes("من أصل"), "Video requests client must show the exact total");
const videoAutomation = read("src/features/videos/services/video-automation.ts");
assert.ok(videoAutomation.includes("getAllVideoRequests(limit = 200, offset = 0)"), "Video request inventory must accept pagination params");
const omnisPipeline = read("src/app/(admin)/admin/omnis/video-pipeline/page.tsx");
assert.ok(omnisPipeline.includes('supabaseServerAdminCount("video_generation_requests")'), "OMNIS pipeline must read the exact request total");
assert.ok(omnisPipeline.includes("من أصل"), "OMNIS pipeline must show the exact total next to the sample summary");
const kidsGamesPage = read("src/app/(admin)/admin/kids/games/page.tsx");
const kidsLevelsPage = read("src/app/(admin)/admin/kids/levels/page.tsx");
assert.ok(kidsGamesPage.includes('supabaseServerAdminCount("kids_games", { column: "published"'), "Kids games published counter must be exact");
assert.ok(kidsGamesPage.includes('{ column: "featured", value: "true" }'), "Kids games featured counter must be exact");
assert.ok(!kidsGamesPage.includes("games.filter((game) => game.published).length"), "Kids games must not tally the sample for published");
assert.ok(kidsLevelsPage.includes('{ column: "mechanic", value: "quiz" }'), "Kids levels quiz counter must be exact");
assert.ok(!kidsLevelsPage.includes("levels.filter((level) => level.published).length"), "Kids levels must not tally the sample for published");

console.log("Admin screen, Facebook feed, and media audit regression contracts passed.");
