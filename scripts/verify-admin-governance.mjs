#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const failures = [];
const read = (path) => {
  const absolute = join(root, path);
  if (!existsSync(absolute)) {
    failures.push("missing file: " + path);
    return "";
  }
  return readFileSync(absolute, "utf8");
};

const navigationPath = "src/features/admin/config/navigation.ts";
const navigation = read(navigationPath);
const permissions = read("src/lib/access/admin-permissions.ts");
const layout = read("src/app/(ar)/admin/layout.tsx");
const sidebar = read("src/features/admin/components/admin-sidebar.tsx");
const adminService = read("src/features/admin/services/admin.ts");
const dashboard = read("src/features/admin/components/admin-platform-command-center.tsx");
const moduleDirectory = read("src/features/admin/components/admin-module-directory.tsx");
// The hub page renders its tabs from section components; the platform tab owns the
// data shaping that the analytics gates below look for.
const analytics = read("src/app/(ar)/admin/analytics/sections/platform.tsx");
const analyticsDashboard = read("src/app/(ar)/admin/analytics/analytics-dashboard.tsx");
const securityService = read("src/features/admin/services/security.ts");
const auditService = read("src/features/admin/services/audit.ts");
const auditMetadata = read("src/features/admin/services/audit-metadata.ts");
const controlPlaneAudit = read("src/features/admin/services/control-plane.ts");
const editorialActions = read("src/app/(ar)/admin/editorial-actions.ts");
const knowledgeActions = read("src/app/(ar)/admin/knowledge/actions.ts");
const androidActions = read("src/app/(ar)/admin/android/actions.ts");
const docs = read("docs/admin/ADMIN_CONSOLE_GOVERNANCE.md");
const packageJson = JSON.parse(read("package.json"));

const groups = [...navigation.matchAll(/key:\s*"([^"]+)",\s*label:\s*"([^"]+)"[\s\S]*?items:\s*\[([\s\S]*?)\]\s*,?/g)]
  .map((group) => ({
    key: group[1],
    label: group[2],
    items: [...group[3].matchAll(/href:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*permission:\s*"([^"]+)"/g)]
      .map((item) => ({ href: item[1], label: item[2], permission: item[3] })),
  }));
const knowledgeAuditCalls = [...knowledgeActions.matchAll(/await recordAdminAuditEventSafely\s*\(/g)];
if (
  !knowledgeActions.includes('import { recordAdminAuditEvent }') ||
  !knowledgeActions.includes('import { runPostCommitAudit }') ||
  !knowledgeActions.includes('() => recordAdminAuditEvent(event)') ||
  knowledgeAuditCalls.length !== 4 ||
  !knowledgeActions.includes('"knowledge.companion.save"') ||
  !knowledgeActions.includes('"knowledge.scholar.save"') ||
  !knowledgeActions.includes('"knowledge.surah.update"') ||
  !knowledgeActions.includes('"knowledge.hadith.save"')
) {
  failures.push("all four Islamic knowledge mutations must append an admin audit event after a successful write");
}
if (
  !androidActions.includes('import { recordAdminAuditEvent }') ||
  !androidActions.includes('import { runPostCommitAudit }') ||
  !androidActions.includes('await recordAdminAuditEventSafely({') ||
  !androidActions.includes('"android.release_setting.update"') ||
  !androidActions.includes('permission: "android.manage"')
) {
  failures.push("Android release-setting mutations must append a permission-scoped admin audit event");
}

const socialManagerRole = permissions.match(/social_manager:\s*\[([\s\S]*?)\],/);
const videoManagerRole = permissions.match(/video_manager:\s*\[([\s\S]*?)\],/);
if (!socialManagerRole || !socialManagerRole[1].includes("'social.manage'") || !socialManagerRole[1].includes("'social.publish'")) {
  failures.push("social_manager must retain social management and publishing permissions");
}
if (socialManagerRole?.[1].includes("'video.manage'") || socialManagerRole?.[1].includes("'video.delete'")) {
  failures.push("social_manager must not manage or delete video-generation resources");
}
if (!videoManagerRole || !videoManagerRole[1].includes("'video.manage'") || videoManagerRole[1].includes("'social.publish'") || videoManagerRole[1].includes("'social.manage'")) {
  failures.push("video_manager must manage production without social publishing permissions");
}
const moduleCatalog = read("src/features/admin/config/modules.ts");
const moduleKeys = [...moduleCatalog.matchAll(/\{\s*key:\s*"([^"]+)"/g)].map((match) => match[1]);
const catalog = moduleKeys.map((key) => ({ key }));
if (catalog.map((module) => module.key).join("|") !== groups.map((group) => group.key).join("|")) {
  failures.push("ADMIN_MODULES must mirror the canonical navigation keys and order");
}
for (const group of groups) {
  const catalogEntry = catalog.find((entry) => entry.key === group.key);
  if (!catalogEntry) {
    failures.push("module catalog is missing navigation group: " + group.key);
    continue;
  }
  if (!moduleCatalog.includes(`routes: routesFor("${group.key}")`)) {
    failures.push("module catalog must derive routes from ADMIN_NAVIGATION for " + group.key);
  }
}
const items = groups.flatMap((group) => group.items);
// Seven, not eight: the build-tools zone was dissolved. Its pages moved to the section whose job they
// serve, or left the navigation as build surfaces reachable by URL.
if (groups.length !== 7) failures.push("expected exactly seven canonical admin navigation zones");
for (const label of ["المحتوى", "المصادر والسيرة", "الإنتاج", "النشر", "عالم الأطفال", "التشغيل", "النظام"]) {
  if (!groups.some((group) => group.label === label)) failures.push("missing canonical admin navigation zone: " + label);
}
const routeInventorySection = docs.split("## 1. جرد المسارات والصلاحيات")[1]?.split("## 2. نطاق الأدوار")[0] ?? "";
const documentedGroups = [...routeInventorySection.matchAll(/^### (.+)$/gm)].map((match) => match[1].trim());
const canonicalGroupLabels = ["المحتوى", "المصادر والسيرة", "الإنتاج", "النشر", "عالم الأطفال", "التشغيل", "النظام"];
if (documentedGroups.join("|") !== canonicalGroupLabels.join("|")) {
  failures.push("admin governance headings must match the canonical navigation zones in the same order");
}
if (!items.length) failures.push("no canonical navigation items were parsed");
if (items.some((item) => !item.label.trim() || !item.permission.trim())) failures.push("navigation item has an empty label or permission");

const iconMap = sidebar.match(/const ICONS: Record<string, LucideIcon> = \{([\s\S]*?)\n\};/);
const registeredIcons = new Set(
  [...(iconMap?.[1] ?? "").matchAll(/(?:^|\n)\s*(?:"([^"]+)"|([a-z0-9-]+)):\s*[A-Z][A-Za-z0-9]*,/g)]
    .map((match) => match[1] ?? match[2]),
);
const usedIcons = [...navigation.matchAll(/icon:\s*"([^"]+)"/g)].map((match) => match[1]);
for (const icon of [...new Set(usedIcons)]) {
  if (!registeredIcons.has(icon)) failures.push("admin navigation references an unregistered sidebar icon: " + icon);
}

const hrefs = items.map((item) => item.href);
for (const href of hrefs) {
  if (hrefs.filter((candidate) => candidate === href).length > 1) {
    failures.push("duplicate admin navigation route: " + href);
  }
}
const socialGroup = groups.find((group) => group.key === "publishing");
const mediaAudioGroup = groups.find((group) => group.key === "production");
const memoryGroup = groups.find((group) => group.key === "production");
if (
  !socialGroup ||
  !socialGroup.items.some((item) => item.href === "/admin/social" && item.permission === "social.read") ||
  !socialGroup.items.some((item) => item.href === "/admin/social/written-studio" && item.permission === "social.read")
) {
  failures.push("social center and written-content studio must both sit in the publishing navigation group under social.read - the pages open on read, their actions keep social.manage");
}
if (
  mediaAudioGroup?.items.some((item) =>
    item.href === "/admin/social" || item.href === "/admin/social/written-studio"
  )
) {
  failures.push("social publishing must not be nested under production navigation");
}
if (
  !docs.includes("`/admin/social/written-studio`") ||
  !docs.includes("مصنع المنشورات المكتوبة لفيسبوك")
) {
  failures.push("admin governance must document the active written-content studio route");
}
if (!memoryGroup?.items.some((item) => item.href === "/admin/memory" && item.permission === "media.read")) {
  failures.push("media library and internal memory must use the canonical /admin/memory route with media.read");
}
if (mediaAudioGroup?.items.some((item) => item.href === "/admin/media")) {
  failures.push("legacy /admin/media redirect must not be exposed as a canonical navigation link");
}
for (const group of groups) {
  const seen = new Set();
  for (const item of group.items) {
    if (seen.has(item.href)) failures.push("duplicate route within navigation group " + group.key + ": " + item.href);
    seen.add(item.href);
  }
}

function routeFile(href) {
  return href === "/admin" ? "src/app/(ar)/admin/page.tsx" : join("src/app/(ar)", href.slice(1), "page.tsx");
}
for (const item of items) {
  if (!existsSync(join(root, routeFile(item.href)))) failures.push("missing page for navigation target: " + item.href);
  if (!permissions.includes("'" + item.permission + "'") && !permissions.includes('"' + item.permission + '"')) {
    failures.push("navigation uses undeclared permission: " + item.permission);
  }
  if (!docs.includes("\`" + item.href + "\`") || !docs.includes("\`" + item.permission + "\`")) {
    failures.push("governance doc is missing route/permission coverage for: " + item.href);
  }
}

// The reverse direction. Every route the governance doc documents must still have
// a page and a navigation entry. This is what catches a page and its navigation
// entry being deleted together: the route table is the one inventory that a
// removal does not touch by accident, so a stale row is the signal.
const documentedAdminRoutes = [...new Set([...docs.matchAll(/^\|\s*`(\/admin[^`]*)`/gm)].map((match) => match[1]))];
for (const href of documentedAdminRoutes) {
  if (!existsSync(join(root, routeFile(href)))) {
    failures.push("governance doc documents a route that has no page: " + href);
  }
  if (!items.some((item) => item.href === href)) {
    failures.push("governance doc documents a route missing from ADMIN_NAVIGATION: " + href);
  }
}

const adminRoot = join(root, "src/app/(ar)/admin");
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else if (entry.isFile() && (path.endsWith("/page.tsx") || path.endsWith("/page.ts"))) out.push(path);
  }
  return out;
}
for (const page of walk(adminRoot)) {
  const source = readFileSync(page, "utf8");
  if (!/requireAdminPermission\(|requireAnyAdminPermission\(|requireAdmin\(|redirect\(/.test(source)) {
    failures.push("admin page has no server-side gate or explicit redirect: " + page.replace(root + "/", ""));
  }
  if (/SUPABASE_SERVICE_ROLE_KEY/.test(source)) failures.push("admin page references a service-role secret variable: " + page.replace(root + "/", ""));
}

for (const token of [
  'robots: { index: false, follow: false }',
  "ADMIN_NAVIGATION",
  "hasAdminPermission",
]) {
  if (!layout.includes(token)) failures.push("admin layout is missing token: " + token);
}
if (!sidebar.includes('placeholder="ابحث في الأقسام..."')) failures.push("desktop admin navigation search is missing");
if (!sidebar.includes('aria-label="اختيار مجموعة الإدارة"') || !sidebar.includes('value={open ?? ""}')) failures.push("mobile admin navigation must use a compact accessible group selector");
if (!dashboard.includes("hasAdminPermission") || !dashboard.includes("availableHrefs")) failures.push("dashboard quick links and section cards must be filtered by the signed-in role");
const dashboardVisibility = read("src/features/admin/services/admin-dashboard-visibility.ts");
if (!dashboard.includes("getVisibleAdminDashboardCountSections") || !dashboard.includes("visibleCountSections.map")) {
  failures.push("dashboard inventory counts must use the permission-filtered section list");
}
if (!dashboardVisibility.includes("ADMIN_DASHBOARD_COUNT_PERMISSIONS") ||
    !dashboardVisibility.includes("permission ? hasAdminPermission(role, permission) : false")) {
  failures.push("dashboard inventory counts must be explicitly permission-mapped and fail closed for unknown tables");
}

if (!dashboard.includes("AdminModuleDirectory groups={availableGroups}")) failures.push("dashboard must use the permission-filtered interactive module directory");
if (!moduleDirectory.includes("FAVORITES_KEY") || !moduleDirectory.includes("RECENTS_KEY") || !moduleDirectory.includes("visibleGroups")) failures.push("admin directory must provide favorites, recent pages, and searchable group filtering");
if (
  !dashboard.includes('hasAdminPermission(role, "audit.read")') ||
  !dashboard.includes('hasAdminPermission(role, "video.manage")') ||
  !dashboard.includes('if (metric.key === "social") return false;')
) {
  failures.push("audit and internal video queue details must respect admin role permissions; retired social metrics must remain hidden");
}
if (!dashboard.includes("attentionItems.length > 0")) failures.push("dashboard must display actionable attention items based on operational counts");
if (!editorialActions.includes("enforceEditorialRateLimit") || !editorialActions.includes("EDITORIAL_RATE_LIMIT_MESSAGE") || !editorialActions.includes("editorialError(EDITORIAL_RATE_LIMIT_MESSAGE)")) failures.push("expected editorial rate-limit denials must redirect to a visible message instead of surfacing as runtime exceptions");
if (editorialActions.includes('await enforceAdminRateLimit(admin, "editorial.')) failures.push("editorial actions must not expose expected rate-limit denials as unhandled exceptions");
if (!analytics.includes("topArticles.filter((article) => article.views > 0)")) failures.push("analytics must not rank articles whose view counts are all zero");
if (!analyticsDashboard.includes("grid-cols-2") || !analyticsDashboard.includes("overflow-x-auto")) failures.push("analytics content and rankings must remain usable on mobile screens");
if (analytics.includes('href="/admin/videos"')) failures.push("analytics page must not link to the retired non-canonical video route");
if (!sidebar.includes('placeholder="ابحث في صفحات الإدارة..."')) failures.push("mobile admin navigation search is missing");
if (!sidebar.includes("filteredMobileGroups") || !sidebar.includes("لا توجد صفحة مطابقة للبحث.")) {
  failures.push("mobile search must filter results and show a no-results state");
}
if (!adminService.includes("admin_role_assignments") || !adminService.includes("requireAdminPermissionApi")) {
  failures.push("admin RBAC/API guard contract missing");
}
const proxy = read("src/proxy.ts");
if (!proxy.includes('headers.set("x-zikr-pathname", pathname)')) {
  failures.push("admin route proxy must forward the requested pathname for safe post-login return navigation");
}
if (
  !adminService.includes("import { headers } from 'next/headers'") ||
  !adminService.includes("requestHeaders.get('x-zikr-pathname')") ||
  !adminService.includes("requestedPath?.startsWith('/admin/')") ||
  !adminService.includes("encodeURIComponent(nextPath)")
) {
  failures.push("unauthenticated admin deep links must return to their original /admin path without allowing external redirects");
}
if (!/catch \(error\) \{[\s\S]*return true;[\s\S]*\}/.test(securityService)) {
  failures.push("destructive-action MFA policy must fail closed when settings cannot be read");
}
if (
  !auditService.includes("sanitizeAdminAuditMetadata") ||
  !auditMetadata.includes("SENSITIVE_KEY") ||
  !auditMetadata.includes("MAX_DEPTH") ||
  !auditMetadata.includes("MAX_STRING_LENGTH") ||
  !auditMetadata.includes("MAX_OBJECT_ENTRIES") ||
  !auditMetadata.includes("MAX_ARRAY_ITEMS")
) {
  failures.push("audit metadata must recursively remove credential-like keys and bound nested values");
}
if (
  !controlPlaneAudit.includes("recordAdminAuditEvent") ||
  !controlPlaneAudit.includes('outcome: "denied"') ||
  !controlPlaneAudit.includes('outcome: "success"') ||
  !controlPlaneAudit.includes("authorized_not_executed") ||
  !controlPlaneAudit.includes("targetResourceFingerprint") ||
  /targetResourceId:\s*input\.requestedResourceId/.test(controlPlaneAudit) ||
  /payload:\s*request\.payload/.test(controlPlaneAudit)
) {
  failures.push("OMNIS control-plane authorization decisions must be audited without raw payloads or resource identifiers");
}
if (packageJson.scripts?.["admin:governance:check"] !== "node scripts/verify-admin-governance.mjs") {
  failures.push("admin:governance:check must be registered");
}
for (const command of ["verify", "verify:pr"]) {
  if (!packageJson.scripts?.[command]?.includes("pnpm admin:governance:check")) {
    failures.push(command + " must include pnpm admin:governance:check");
  }
}


const pinnedSiteContent = read("src/features/site-content/services/site-content.ts");
const managedContentService = read("src/features/admin/services/content.ts");
const contentPublisher = read("scripts/jobs/content-publishing.ts");
const supabaseTypes = read("src/lib/types/supabase.ts");
const pinnedTypeStart = supabaseTypes.indexOf("pinned_messages: {");
const pinnedTypeEnd = supabaseTypes.indexOf("prayer_locations: {", pinnedTypeStart);
const pinnedType = pinnedTypeStart >= 0 && pinnedTypeEnd > pinnedTypeStart
  ? supabaseTypes.slice(pinnedTypeStart, pinnedTypeEnd)
  : "";
if (!pinnedType.includes("published: boolean") || pinnedType.includes("is_active") || pinnedType.includes("priority") || pinnedType.includes("type: string")) {
  failures.push("pinned_messages generated type must match the live published/CTA schema");
}
if (!pinnedSiteContent.includes(".select('id, title, body, cta_label, cta_href, published, created_at, updated_at')") ||
    !pinnedSiteContent.includes(".eq('published', true)") ||
    pinnedSiteContent.includes("is_active") ||
    pinnedSiteContent.includes("priority")) {
  failures.push("public pinned-message reader must use the canonical published schema");
}
if (!managedContentService.includes('.select("id, title, published, created_at, updated_at")') ||
    !managedContentService.includes("published: item.published ?? false") ||
    managedContentService.includes('table === "pinned_messages" ? "is_active"')) {
  failures.push("admin content manager must read and mutate pinned_messages through published");
}
const publisherTables = contentPublisher.match(/const CONTENT_TABLES = new Set\(\[([\s\S]*?)\]\);/)?.[1] ?? "";
const scheduledPublicationPatch = contentPublisher.match(
  /body:\s*JSON\.stringify\(\{\s*published:\s*true,\s*updated_at:\s*[A-Za-z_$][\w$]*\s*\}\)/,
);
if (
  !publisherTables.includes('"pinned_messages"') ||
  !contentPublisher.includes("`/rest/v1/${item.content_table}?") ||
  !scheduledPublicationPatch ||
  contentPublisher.includes('item.content_table === "pinned_messages" ? "is_active"')
) {
  failures.push("scheduled content publisher must publish pinned_messages through the canonical published column");
}

if (failures.length) {
  console.error("ADMIN_GOVERNANCE_CHECK_FAILED");
  for (const failure of failures) console.error("❌ " + failure);
  process.exit(1);
}

console.log("✅ Admin governance passed: " + groups.length + " groups, " + items.length + " routes, page gates, permission map, mobile search, audit/MFA invariants, and documented route coverage.");
