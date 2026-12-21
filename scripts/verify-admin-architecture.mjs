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
    ["/admin/content", "المحتوى والمكتبة والتحرير", "content.manage"],
    ["/admin/categories", "التصنيفات", "content.manage"],
    ["/admin/occasions", "المناسبات", "content.manage"],
    ["/admin/relations", "الربط بين المحتوى", "content.manage"],
    ["/admin/sections", "الأقسام وترتيبها", "sections.manage"],
    ["/admin/search", "البحث والفهرسة", "content.manage"],
  ],
  "المصادر والسيرة": [
    ["/admin/sources", "مصادر المحتوى", "sources.manage"],
    ["/admin/knowledge", "المعرفة الإسلامية", "knowledge.manage"],
    ["/admin/seerah", "السيرة النبوية", "knowledge.manage"],
    ["/admin/prophets", "الأنبياء", "prophets.manage"],
    ["/admin/battles", "الغزوات", "battles.manage"],
  ],
  "الإنتاج": [
    ["/admin/video", "مركز الفيديو والإنتاج", "video.read"],
    ["/admin/video/requests", "طلبات الفيديو والطابور", "video.read"],
    ["/admin/video/studio", "استوديو الفيديو", "video.read"],
    ["/admin/video/library", "مكتبات الفيديو", "video.read"],
    ["/admin/video/templates", "استوديو القوالب", "video.read"],
    ["/admin/video/quality", "الجودة والأداء", "video.read"],
    ["/admin/omnis/video-pipeline", "خط إنتاج الفيديو", "system.manage"],
    ["/admin/audio", "مركز الصوت", "audio.manage"],
    ["/admin/audio/quran", "تلاوات القرآن", "audio.manage"],
    ["/admin/audio/adhan", "الأذان", "audio.manage"],
    ["/admin/audio/tts", "تحويل النص إلى صوت", "audio.manage"],
    ["/admin/site-audio", "صوت الموقع والتذكيرات", "audio.manage"],
    ["/admin/memory", "مكتبة الوسائط والذاكرة", "media.manage"],
  ],
  "النشر": [
    ["/admin/social", "مركز النشر الاجتماعي", "social.manage"],
    ["/admin/social/written-studio", "مصنع المنشورات المكتوبة", "social.manage"],
    ["/admin/video/control-centre", "مواعيد النشر", "video.read"],
    ["/admin/omnis/push", "حملات الإشعارات", "system.manage"],
    ["/admin/analytics", "تحليلات المنصة", "analytics.read"],
    ["/admin/seo", "تحسين الظهور", "site.metadata.manage"],
  ],
  "عالم الأطفال": [
    ["/admin/kids", "محتوى الأطفال", "kids.manage"],
    ["/admin/kids/games", "الألعاب", "kids.manage"],
    ["/admin/kids/levels", "المستويات", "kids.manage"],
    ["/admin/kids/assets", "الأصول", "kids.manage"],
  ],
  "التشغيل": [
    ["/admin", "لوحة التحكم", "dashboard.view"],
    ["/admin/queues", "مركز الطوابير", "dashboard.view"],
    ["/admin/health", "صحة النظام", "system.manage"],
    ["/admin/notifications", "التنبيهات", "notifications.manage"],
    ["/admin/reminders", "التذكيرات", "notifications.manage"],
    ["/admin/automation", "التشغيل الآلي", "system.manage"],
    ["/admin/omnis/cloud", "مركز الخدمات السحابية", "system.manage"],
    ["/admin/free-tier", "حدود الخطط المجانية", "system.manage"],
  ],
  "النظام": [
    ["/admin/audit", "سجل التدقيق", "audit.read"],
    ["/admin/release", "مركز الإصدار", "release.manage"],
    ["/admin/android", "إصدار أندرويد", "android.manage"],
    ["/admin/users", "المستخدمون والأدوار", "users.read"],
    ["/admin/security", "أمن لوحة الإدارة", "security.manage"],
    ["/admin/settings", "إعدادات الإدارة", "settings.manage"],
    ["/admin/secrets", "متغيرات التشغيل والأسرار", "settings.manage"],
  ],
  "أدوات البناء": [
    ["/admin/omnis", "مركز القيادة والتحكم", "system.manage"],
    ["/admin/omnis/project", "مستكشف المشروع", "system.manage"],
    ["/admin/omnis/studio", "استوديو الموقع والتطبيق", "system.manage"],
    ["/admin/omnis/pages", "منشئ الصفحات", "system.manage"],
    ["/admin/omnis/workflows", "مصمم سير العمل", "system.manage"],
    ["/admin/omnis/database", "استوديو قاعدة البيانات", "system.manage"],
    ["/admin/omnis/agents", "وكلاء أومنيس", "system.manage"],
    ["/admin/omnis/code", "مركز تطوير الكود", "system.manage"],
    ["/admin/omnis/experience", "تجربة الموقع", "system.manage"],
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
if (!socialPage.includes('requireAdminPermission("social.manage")') || !socialPage.includes("AdminSocialClient")) {
  failures.push("social publishing center must remain protected by social.manage");
}
if (
  !writtenSocialPage.includes('requireAdminPermission("social.manage")') ||
  !writtenSocialPage.includes("WrittenStudioClient") ||
  !writtenSocialPage.includes("./written-studio-client")
) {
  failures.push("written Facebook studio must remain an operational social.manage page");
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
  !socialNavigationGroup[1].includes('permission: "social.manage"') ||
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
// A tab is not a room. Every address that became a tab of another page keeps working as an alias,
// and it has to land on the tab that carries its function: an alias that renders nothing, or that
// lands on the wrong tab, is a page that stopped working while still answering 200.
for (const [aliasPath, target] of [
  ["src/app/(ar)/admin/video/clips/page.tsx", "/admin/video/library?tab=clips"],
  ["src/app/(ar)/admin/video/studio/curated/page.tsx", "/admin/video/library?tab=curated"],
  ["src/app/(ar)/admin/video/qa/page.tsx", "/admin/video/quality?tab=checks"],
  ["src/app/(ar)/admin/video/performance/page.tsx", "/admin/video/quality?tab=performance"],
]) {
  const page = read(aliasPath);
  if (!page.includes("redirect(") || !page.includes(target)) {
    failures.push("video alias must redirect to " + target + ": " + aliasPath);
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
