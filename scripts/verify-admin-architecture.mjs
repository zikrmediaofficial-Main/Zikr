#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const failures = [];

function read(path) {
  const absolute = join(ROOT, path);
  if (!existsSync(absolute)) {
    failures.push("missing file: " + path);
    return "";
  }
  return readFileSync(absolute, "utf8");
}

const navigationPath = "src/features/admin/config/navigation.ts";
const navigation = read(navigationPath);

// The spec of record is the eight-section rebuild of 21 December 2026: المحتوى، المصادر والسيرة،
// الإنتاج، النشر، عالم الأطفال، التشغيل، النظام، أدوات البناء. The daily section was removed on
// the owner's instruction and لوحة التحكم became a pinned home above the sections, so this list
// is the rebuild's own architecture, not a description of it.
const CANONICAL_ARCHITECTURE = {
  "المحتوى": [
    ["/admin/content", "المحتوى والمكتبة والتحرير", "content.read"],
    ["/admin/categories", "التصنيفات", "content.read"],
    ["/admin/occasions", "المناسبات", "content.read"],
    ["/admin/relations", "الربط بين المحتوى", "content.read"],
    ["/admin/sections", "الأقسام وترتيبها", "sections.read"],
    ["/admin/search", "البحث والفهرسة", "content.read"],
  ],
  "المصادر والسيرة": [
    ["/admin/sources", "مصادر المحتوى", "sources.read"],
    ["/admin/knowledge", "المعرفة الإسلامية", "knowledge.read"],
    ["/admin/seerah", "السيرة النبوية", "knowledge.read"],
    ["/admin/prophets", "الأنبياء", "prophets.read"],
    ["/admin/battles", "الغزوات", "battles.read"],
  ],
  "الإنتاج": [
    ["/admin/video", "مركز الفيديو والإنتاج", "video.read"],
    ["/admin/video/requests", "طلبات الفيديو والطابور", "video.read"],
    ["/admin/video/studio", "استوديو الفيديو", "video.read"],
    ["/admin/video/library", "مكتبات الفيديو", "video.read"],
    ["/admin/video/templates", "استوديو القوالب", "video.read"],
    ["/admin/video/quality", "الجودة والأداء", "video.read"],
    ["/admin/omnis/video-pipeline", "خط إنتاج الفيديو", "system.read"],
    ["/admin/audio", "مركز الصوت", "audio.read"],
    ["/admin/audio/quran", "تلاوات القرآن", "audio.read"],
    ["/admin/audio/tts", "تحويل النص إلى صوت", "audio.read"],
    ["/admin/site-audio", "صوت الموقع والتذكيرات", "audio.read"],
    ["/admin/memory", "مكتبة الوسائط والذاكرة", "media.read"],
  ],
  "النشر": [
    ["/admin/social", "مركز النشر الاجتماعي", "social.read"],
    ["/admin/social/written-studio", "مصنع المنشورات المكتوبة", "social.read"],
    ["/admin/video/control-centre", "مواعيد النشر", "video.read"],
    ["/admin/omnis/push", "حملات الإشعارات", "system.read"],
    ["/admin/analytics", "تحليلات المنصة", "analytics.read"],
    ["/admin/seo", "تحسين الظهور", "site.metadata.read"],
  ],
  "عالم الأطفال": [
    ["/admin/kids", "محتوى الأطفال", "kids.read"],
    ["/admin/kids/games", "الألعاب", "kids.read"],
    ["/admin/kids/levels", "المستويات", "kids.read"],
    ["/admin/kids/assets", "الأصول", "kids.read"],
  ],
  "التشغيل": [
    ["/admin", "لوحة التحكم", "dashboard.view"],
    ["/admin/queues", "مركز الطوابير", "dashboard.view"],
    ["/admin/health", "صحة النظام", "system.read"],
    ["/admin/notifications", "التنبيهات", "notifications.read"],
    ["/admin/reminders", "التذكيرات", "notifications.read"],
    ["/admin/automation", "التشغيل الآلي", "system.read"],
    ["/admin/omnis/cloud", "مركز الخدمات السحابية", "system.read"],
    ["/admin/free-tier", "حدود الخطط المجانية", "system.read"],
  ],
  "النظام": [
    ["/admin/audit", "سجل التدقيق", "audit.read"],
    ["/admin/release", "مركز الإصدار", "release.read"],
    ["/admin/android", "إصدار أندرويد", "android.read"],
    ["/admin/users", "المستخدمون والأدوار", "users.read"],
    ["/admin/security", "أمن لوحة الإدارة", "security.read"],
    ["/admin/settings", "إعدادات الإدارة", "settings.read"],
    ["/admin/secrets", "متغيرات التشغيل والأسرار", "settings.read"],
  ],
  "أدوات البناء": [
    ["/admin/omnis", "مركز القيادة والتحكم", "system.read"],
    ["/admin/omnis/project", "مستكشف المشروع", "system.read"],
    ["/admin/omnis/studio", "استوديو الموقع والتطبيق", "system.read"],
    ["/admin/omnis/pages", "منشئ الصفحات", "system.read"],
    ["/admin/omnis/workflows", "مصمم سير العمل", "system.read"],
    ["/admin/omnis/database", "استوديو قاعدة البيانات", "system.read"],
    ["/admin/omnis/agents", "وكلاء أومنيس", "system.read"],
    ["/admin/omnis/code", "مركز تطوير الكود", "system.read"],
    ["/admin/omnis/experience", "تجربة الموقع", "system.read"],
  ],
};

const expectedGroups = Object.keys(CANONICAL_ARCHITECTURE);
const groupMatches = [...navigation.matchAll(/key:\s*"([^"]+)"\s*,\s*label:\s*"([^"]+)"/g)];
const groupLabels = groupMatches.map((match) => match[2]);

if (groupLabels.join("|") !== expectedGroups.join("|")) {
  failures.push(
    "Admin navigation groups do not match the canonical architecture: expected " +
      expectedGroups.join(" > "),
  );
}

function routeExists(href) {
  const page = href === "/admin"
    ? "src/app/(ar)/admin/page.tsx"
    : join("src/app/(ar)", href.slice(1), "page.tsx");
  return existsSync(join(ROOT, page));
}

for (const [groupLabel, items] of Object.entries(CANONICAL_ARCHITECTURE)) {
  for (const [href, label, permission] of items) {
    const expected = [
      `href: "${href}"`,
      `label: "${label}"`,
      `permission: "${permission}"`,
    ];
    const blockFound =
      navigation.includes(expected[0]) &&
      navigation.includes(expected[1]) &&
      navigation.includes(expected[2]);

    if (!blockFound) {
      failures.push(
        `missing canonical navigation item: ${groupLabel} > ${label} (${href})`,
      );
    }

    if (!routeExists(href)) {
      failures.push("canonical navigation target has no page: " + href);
    }
  }
}


const visibleLabels = [
  ...navigation.matchAll(/label:\s*["']([^"']+)["']/g),
].map((m) => m[1]);
for (const label of visibleLabels) {
  if (/[A-Za-z]{3,}/.test(label)) {
    failures.push("admin navigation label is not Arabic: " + label);
  }
}

const retiredAdminRouteFiles = [
  "src/app/(ar)/admin/videos/page.tsx",
  "src/app/(ar)/admin/video-factory/page.tsx",
  "src/app/(ar)/admin/video-factory/sources/page.tsx",
  "src/app/(ar)/admin/video-factory/scripts/page.tsx",
  "src/app/(ar)/admin/video-factory/voices/page.tsx",
  "src/app/(ar)/admin/video-factory/visuals/page.tsx",
  "src/app/(ar)/admin/video-factory/templates/page.tsx",
  "src/app/(ar)/admin/video-factory/qa/page.tsx",
  "src/app/(ar)/admin/video-factory/queue/page.tsx",
  "src/app/(ar)/admin/video-factory/scheduler/page.tsx",
  "src/app/(ar)/admin/video-factory/publishing/page.tsx",
  "src/app/(ar)/admin/ai-video/page.tsx",
  "src/app/(ar)/admin/ai-video/curated/page.tsx",
  "src/app/(ar)/admin/social/youtube-import/page.tsx",
  "src/app/(ar)/admin/alerts/page.tsx",
  "src/app/(ar)/admin/control/page.tsx",
  "src/app/(ar)/admin/media/page.tsx",
  "src/app/(ar)/admin/audio/site-audio/page.tsx",
];
for (const path of retiredAdminRouteFiles) {
  if (existsSync(join(ROOT, path))) {
    failures.push("retired admin compatibility route must not exist: " + path);
  }
}

const socialPage = read("src/app/(ar)/admin/social/page.tsx");
const writtenSocialPage = read("src/app/(ar)/admin/social/written-studio/page.tsx");
const writtenSocialClient = read("src/app/(ar)/admin/social/written-studio/written-studio-client.tsx");
const writtenSocialApi = read("src/app/api/admin/social/written/route.ts");
if (!socialPage.includes('requireAdminPermission("social.read")') || !socialPage.includes("AdminSocialClient")) {
  failures.push("social publishing center must remain protected by social.read");
}
if (
  !writtenSocialPage.includes('requireAdminPermission("social.read")') ||
  !writtenSocialPage.includes("WrittenStudioClient") ||
  !writtenSocialPage.includes("./written-studio-client")
) {
  failures.push("written Facebook studio must remain an operational social.read page");
}
if (
  !writtenSocialClient.includes('fetch("/api/admin/social/written"') ||
  !/method:\s*"POST"/.test(writtenSocialClient) ||
  !writtenSocialClient.includes("معاينة نص المنشور")
) {
  failures.push("written Facebook studio must retain generation, queue loading and post preview UI");
}
if (
  !writtenSocialApi.includes('requireAdminApi("social.manage")') ||
  !writtenSocialApi.includes('requireAdminStepUpApi("social.publish"') ||
  !writtenSocialApi.includes('dispatchGitHubWorkflow("generate-written-content.yml"')
) {
  failures.push("written Facebook API must enforce management permission plus publishing permission with MFA step-up before controlled workflow dispatch");
}
const socialNavigationGroup = navigation.match(/key:\s*"publishing"[\s\S]*?items:\s*\[([\s\S]*?)\]/);
if (
  !socialNavigationGroup?.[1].includes('href: "/admin/social"') ||
  !socialNavigationGroup[1].includes('permission: "social.read"') ||
  !socialNavigationGroup[1].includes('href: "/admin/social/written-studio"')
) {
  failures.push("social center and written-content studio must appear in the dedicated social navigation group");
}
const audioNavigationGroup = navigation.match(/key:\s*"production"[\s\S]*?items:\s*\[([\s\S]*?)\]/);
if (audioNavigationGroup?.[1].includes('href: "/admin/social/written-studio"')) {
  failures.push("written social publishing must not be nested under production navigation");
}
for (const canonicalPath of [
  "src/app/(ar)/admin/video/page.tsx",
  "src/app/(ar)/admin/video/requests/page.tsx",
  "src/app/(ar)/admin/video/studio/page.tsx",
  "src/app/(ar)/admin/video/library/page.tsx",
  "src/app/(ar)/admin/video/templates/page.tsx",
  "src/app/(ar)/admin/video/quality/page.tsx",
]) {
  const page = read(canonicalPath);
  if (/\bredirect\(/.test(page)) failures.push("canonical video route must render directly: " + canonicalPath);
}
// A tab is not a room. Every address that became a tab of another page keeps working as an edge
// rule, and it has to land on the tab that carries its function: an address that renders nothing,
// or that lands on the wrong tab, is a page that stopped working while still answering 200.
//
// The page is gone on purpose. It used to answer 200 with a redirect body, which cost a Worker
// invocation to say nothing; public/_redirects answers the same address before the Worker runs.
const edgeRedirects = read("public/_redirects");
for (const [alias, target] of [
  ["/admin/video/clips", "/admin/video/library?tab=clips"],
  ["/admin/video/studio/curated", "/admin/video/library?tab=curated"],
  ["/admin/video/qa", "/admin/video/quality?tab=checks"],
  ["/admin/video/performance", "/admin/video/quality?tab=performance"],
]) {
  if (existsSync(join(ROOT, `src/app/(ar)${alias}/page.tsx`))) {
    failures.push("retired video alias must not keep a page: " + alias);
  }
  if (!edgeRedirects.includes(`${alias} ${target} 301`)) {
    failures.push("retired video alias must answer from the edge to " + target + ": " + alias);
  }
}

const hrefs = [...navigation.matchAll(/href:\s*["']([^"']+)["']/g)].map((m) => m[1]);
const duplicateHrefs = hrefs.filter((href, index) => hrefs.indexOf(href) !== index);
for (const href of [...new Set(duplicateHrefs)]) {
  failures.push("duplicate admin navigation href: " + href);
}

const permissionRefs = [
  ...navigation.matchAll(/permission:\s*["']([^"']+)["']/g),
].map((m) => m[1]);
const permissions = read("src/lib/access/admin-permissions.ts");
for (const permission of [...new Set(permissionRefs)]) {
  if (
    !permissions.includes("'" + permission + "'") &&
    !permissions.includes('"' + permission + '"')
  ) {
    failures.push(
      "navigation references undefined admin permission: " + permission,
    );
  }
}

const packageJson = JSON.parse(read("package.json"));
if (!packageJson.scripts?.["admin:architecture:check"]) {
  failures.push("admin:architecture:check is not registered");
}
if (!packageJson.scripts?.verify?.includes("pnpm admin:architecture:check")) {
  failures.push("verify must include pnpm admin:architecture:check");
}
if (!packageJson.scripts?.["verify:pr"]?.includes("pnpm admin:architecture:check")) {
  failures.push("verify:pr must include pnpm admin:architecture:check");
}

// Security invariants: the MFA policy and admin status reads must never fail open or look like real zeros.
const stepUp = read("src/features/admin/services/security.ts");
if (!/catch \(error\) \{[\s\S]*return true;[\s\S]*\}/.test(stepUp)) {
  failures.push("destructive-action MFA policy must fail closed (return true when the setting cannot be read)");
}
if (/destructiveMfaRequired[\s\S]{0,400}\.catch\(\(\) => \[\]\)/.test(stepUp)) {
  failures.push("destructive-action MFA policy must not swallow read errors as an empty result");
}
if (!existsSync(join(ROOT, "src/features/admin/services/safe-read.ts"))) {
  failures.push("missing shared safe-read helper used to report unavailable admin data");
}

if (failures.length) {
  console.error("ADMIN_ARCHITECTURE_CHECK_FAILED");
  for (const failure of failures) console.error("❌ " + failure);
  process.exit(1);
}

const count = Object.values(CANONICAL_ARCHITECTURE).reduce(
  (sum, items) => sum + items.length,
  0,
);
console.log(
  `✅ فحص بنية لوحة الإدارة نجح: ${expectedGroups.length} مجموعات، ${count} مسارًا أساسيًا.`,
);
