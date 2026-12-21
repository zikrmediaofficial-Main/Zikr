export const ADMIN_PERMISSIONS = {
  'admin.access': 'الوصول إلى لوحة الإدارة',
  'dashboard.view': 'عرض لوحة التحكم',
  'content.manage': 'إدارة المحتوى التحريري',
  'content.publish': 'نشر وإلغاء نشر المحتوى',
  'content.delete': 'حذف المحتوى',
  'library.manage': 'إدارة مكتبة المحتوى',
  'sources.manage': 'إدارة مصادر المحتوى',
  'knowledge.manage': 'إدارة المعرفة الإسلامية',
  'kids.manage': 'إدارة محتوى الأطفال',
  'prophets.manage': 'إدارة قصص الأنبياء',
  'battles.manage': 'إدارة الغزوات والبيانات التاريخية',
  'media.manage': 'إدارة الوسائط',
  // Looking at the video factory and running it are separate acts. Until this existed,
  // video.manage was the only way to open the control centre, so any account that could see
  // the page could also press its switches: a reader account was a write credential. The read
  // permission is granted to exactly the roles that already hold video.manage, so nobody's
  // reach changes - what changes is that "can look" is now expressible on its own.
  'video.read': 'عرض الفيديوهات والتوليد',
  'video.manage': 'إدارة الفيديوهات والتوليد',
  'video.delete': 'حذف عمليات توليد الفيديو',
  'social.manage': 'إدارة النشر الاجتماعي',
  'social.publish': 'تنفيذ النشر الاجتماعي',
  'sections.manage': 'إدارة ظهور وترتيب الأقسام',
  'users.read': 'عرض المستخدمين',
  'users.roles': 'إدارة أدوار المستخدمين',
  'analytics.read': 'عرض التحليلات',
  'audio.manage': 'إدارة المقاطع الصوتية',
  'android.manage': 'إدارة إصدارات Android',
  'site.metadata.manage': 'إدارة البيانات العامة للموقع (SEO والصفحة الرئيسية وروابط التواصل)',
  'settings.manage': 'إدارة إعدادات النظام والإدارة العامة',
  'audit.read': 'عرض سجل الإدارة',
  'notifications.manage': 'إدارة إشعارات الإدارة',
  'security.manage': 'إدارة أمن لوحة الإدارة',
  'release.manage': 'إدارة مركز الإصدار',
  'system.manage': 'إدارة عمليات النظام والتشغيل',
  // Reading an area and acting in it are separate permissions, for the same reason video.read
  // exists: before these, the manage permission of an area was also the only way to open its
  // pages, so any account that could look could also press. Each read is granted to exactly the
  // roles that already hold the matching manage, so nobody's reach changes - what changes is that
  // "can look" is now expressible on its own, and a reader account stops being a write credential.
  'content.read': 'عرض المحتوى التحريري',
  'sources.read': 'عرض مصادر المحتوى',
  'knowledge.read': 'عرض المعرفة الإسلامية',
  'kids.read': 'عرض محتوى الأطفال',
  'prophets.read': 'عرض قصص الأنبياء',
  'battles.read': 'عرض الغزوات والبيانات التاريخية',
  'media.read': 'عرض الوسائط',
  'social.read': 'عرض النشر الاجتماعي',
  'sections.read': 'عرض الأقسام وترتيبها',
  'audio.read': 'عرض المقاطع الصوتية',
  'android.read': 'عرض إصدارات Android',
  'site.metadata.read': 'عرض البيانات العامة للموقع',
  'settings.read': 'عرض إعدادات النظام',
  'notifications.read': 'عرض إشعارات الإدارة',
  'security.read': 'عرض أمن لوحة الإدارة',
  'release.read': 'عرض مركز الإصدار',
  'system.read': 'عرض عمليات النظام والتشغيل',
} as const;

export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;
export type AdminAssignedRole =
  | 'super_admin'
  | 'content_manager'
  | 'editor'
  | 'video_manager'
  | 'video_reader'
  | 'panel_reader'
  | 'social_manager'
  | 'moderator'
  | 'seo_manager'
  | 'analyst'
  | 'support';
export type AdminRole = 'user' | 'admin' | AdminAssignedRole;

const ALL_ADMIN_PERMISSIONS = Object.keys(ADMIN_PERMISSIONS) as AdminPermission[];

export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  user: [],
  admin: ALL_ADMIN_PERMISSIONS,
  super_admin: ALL_ADMIN_PERMISSIONS,
  content_manager: [
    'admin.access', 'dashboard.view', 'content.manage', 'content.publish', 'content.delete',
    'library.manage', 'sources.manage', 'knowledge.manage', 'kids.manage', 'prophets.manage',
    'battles.manage', 'media.manage', 'sections.manage', 'analytics.read', 'audit.read',
    'content.read', 'sources.read', 'knowledge.read', 'kids.read', 'prophets.read',
    'battles.read', 'media.read', 'sections.read',
  ],
  editor: [
    'admin.access', 'dashboard.view', 'content.manage', 'content.publish', 'library.manage',
    'sources.manage', 'knowledge.manage', 'kids.manage', 'prophets.manage', 'battles.manage',
    'media.manage', 'sections.manage', 'analytics.read',
    'content.read', 'sources.read', 'knowledge.read', 'kids.read', 'prophets.read',
    'battles.read', 'media.read', 'sections.read',
  ],
  video_manager: [
    'admin.access', 'dashboard.view', 'media.manage', 'video.read', 'video.manage', 'video.delete',
    'analytics.read', 'audit.read', 'media.read',
  ],
  video_reader: [
    'admin.access', 'dashboard.view', 'video.read', 'analytics.read', 'audit.read',
  ],
  // A reader that spans the panel: every area visible, no area actionable. Modelled on video_reader,
  // which proved the shape - it holds reads and no manage, and the tests hold it to that.
  panel_reader: [
    'admin.access', 'dashboard.view', 'analytics.read', 'audit.read',
    'content.read', 'sources.read', 'knowledge.read', 'kids.read', 'prophets.read',
    'battles.read', 'media.read', 'social.read', 'sections.read', 'audio.read',
    'android.read', 'site.metadata.read', 'settings.read', 'notifications.read',
    'security.read', 'release.read', 'system.read', 'video.read',
  ],
  social_manager: [
    'admin.access', 'dashboard.view', 'media.manage', 'social.manage',
    'social.publish', 'analytics.read', 'audit.read', 'notifications.manage',
    'media.read', 'social.read', 'notifications.read',
  ],
  moderator: [
    'admin.access', 'dashboard.view', 'content.manage', 'library.manage', 'kids.manage',
    'analytics.read', 'audit.read', 'content.read', 'kids.read',
  ],
  seo_manager: [
    'admin.access', 'dashboard.view', 'content.manage', 'analytics.read', 'site.metadata.manage',
    'audit.read', 'content.read', 'site.metadata.read',
  ],
  analyst: [
    'admin.access', 'dashboard.view', 'analytics.read', 'audit.read',
  ],
  support: [
    'admin.access', 'dashboard.view', 'users.read', 'analytics.read', 'notifications.manage',
    'notifications.read',
  ],
};

/**
 * لماذا لا تُترجم قراءة الصلاحيات الفاشلة إلى دور؟
 *
 * الدور هنا سلطة: كل قيمة تُعاد تعني قرارًا. وحين تفشل قراءة جدول التعيينات لا
 * نعرف الدور، فلا يجوز أن نعيد "user" لأن ذلك قرار سحب صلاحية لم يتخذه أحد، ولا
 * أن نعيد "admin" لأن ذلك منح صلاحية لم تُقرأ. الحالتان مختلفتان بنيويًا:
 * resolved تعني "هذا هو الدور"، وunresolved تعني "لم نستطع معرفته" ويجب أن تُعرض
 * للمستخدم كخطأ قابل لإعادة المحاولة، لا كرفض دخول.
 */
export type AdminRoleUnresolvedReason =
  | "assignment_lookup_failed"
  | "profile_lookup_failed"
  | "profile_query_failed"
  | "auth_lookup_failed";

export type AdminRoleResolution =
  | { status: "resolved"; role: AdminRole }
  | { status: "unresolved"; reason: AdminRoleUnresolvedReason };

/**
 * Resolve the effective admin role from the legacy profile flag and the
 * delegated-role assignment, keeping "we could not read it" distinct from
 * "it is not an admin".
 */
export function resolveAdminRoleState(
  profileRole: unknown,
  assignmentRole: unknown,
  assignmentLookupFailed = false,
): AdminRoleResolution {
  if (profileRole !== "admin") return { status: "resolved", role: "user" };
  if (assignmentLookupFailed) return { status: "unresolved", reason: "assignment_lookup_failed" };
  if (assignmentRole === null || assignmentRole === undefined) return { status: "resolved", role: "admin" };
  if (
    typeof assignmentRole !== "string" ||
    !Object.prototype.hasOwnProperty.call(ADMIN_ROLE_PERMISSIONS, assignmentRole)
  ) {
    // قيمة دور غير معروفة عطب في البيانات لا فشل قراءة؛ لا تُمنح صلاحية، وتُسجَّل.
    return { status: "resolved", role: "user" };
  }
  return { status: "resolved", role: assignmentRole as AdminRole };
}

/**
 * للعرض فقط (جداول المستخدمين وصفحة الملف). بوابات الوصول تستخدم
 * resolveAdminRoleState حتى لا يتحول فشل القراءة إلى قرار صلاحية.
 */
export function resolveAdminRole(
  profileRole: unknown,
  assignmentRole: unknown,
  assignmentLookupFailed = false,
): AdminRole {
  const resolution = resolveAdminRoleState(profileRole, assignmentRole, assignmentLookupFailed);
  return resolution.status === "resolved" ? resolution.role : "user";
}

export function hasAdminPermission(role: AdminRole, permission: AdminPermission): boolean {
  return Boolean(ADMIN_ROLE_PERMISSIONS[role]?.includes(permission));
}

export function getAdminPermissions(role: AdminRole): readonly AdminPermission[] {
  return ADMIN_ROLE_PERMISSIONS[role] ?? [];
}
