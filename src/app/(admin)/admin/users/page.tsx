export const dynamic = "force-dynamic";
import { Card } from "@/components/ui/card";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission, resolveAdminRole } from "@/features/admin/services/permissions";
import {
  supabaseServerAdminRequest,
  supabaseServerAdminCount,
} from "@/lib/supabase/server";
import { UsersTable } from "@/features/admin/components/users-table";
import { RolePermissionsMatrix } from "@/features/admin/components/role-permissions-matrix";

interface UserProfile {
  id: string;
  display_name: string | null;
  email: string | null;
  role: "user" | "admin" | null;
  effective_role?: string;
  avatar_url: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface AdminActionAudit {
  id: string;
  actor_user_id: string | null;
  action: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

async function getRecentAdminActions(): Promise<{ rows: AdminActionAudit[]; ok: boolean }> {
  try {
    const rows = await supabaseServerAdminRequest<AdminActionAudit[]>(
      "/rest/v1/admin_audit_events?select=id,actor_user_id,action,metadata,created_at&order=created_at.desc&limit=12",
      { cache: "no-store" }
    );
    return { rows: rows ?? [], ok: true };
  } catch (error) {
    console.error("Failed to fetch admin activity:", error);
    return { rows: [], ok: false };
  }
}

/**
 * A page of users, newest first.
 *
 * The list used to be one read with limit=200 and no way past it: the 201st account had no
 * route, and the page could not say so. It pages by cursor on created_at now — the same shape
 * as the audit log — so «عرض 200 من 340» comes with a way to the other 140.
 */
const PAGE_SIZE = 200;

function buildUsersHref(params: { before?: string | null }): string {
  return params.before ? `/admin/users?before=${encodeURIComponent(params.before)}` : "/admin/users";
}

async function getUsers(before: string): Promise<{ rows: UserProfile[]; ok: boolean }> {
  try {
    const users = await supabaseServerAdminRequest<UserProfile[]>(
      "/rest/v1/profiles?select=id,display_name,email,role,avatar_url,created_at,updated_at" +
        (before ? `&created_at=lt.${encodeURIComponent(before)}` : "") +
        `&order=created_at.desc&limit=${PAGE_SIZE}`,
      { cache: "no-store" }
    );
    const userIds = (users ?? []).map((user) => user.id).filter(Boolean);
    const assignments = userIds.length
      ? await supabaseServerAdminRequest<Array<{ user_id: string; role: string }>>(
          "/rest/v1/admin_role_assignments?select=user_id,role&user_id=in.(" +
            userIds.map((id) => encodeURIComponent(id)).join(",") +
            ")&limit=" + userIds.length,
          { cache: "no-store" },
        )
      : [];
    const roleByUser = new Map(assignments.map((row) => [row.user_id, row.role]));
    return {
      rows: (users || []).map((user) => ({
        ...user,
        effective_role: resolveAdminRole(user.role, roleByUser.get(user.id)),
      })),
      ok: true,
    };
  } catch (error) {
    console.error("Failed to fetch users:", error);
    return { rows: [], ok: false };
  }
}

async function getTotalUsers(): Promise<number | null> {
  try {
    return await supabaseServerAdminCount("profiles");
  } catch (error) {
    console.error("Failed to count users:", error);
    return null;
  }
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string }>;
}) {
  const params = await searchParams;
  const before = typeof params.before === "string" && params.before.trim() ? params.before.trim() : "";
  const currentAdmin = await requireAdminPermission("users.read");
  const canReadAudit = hasAdminPermission(currentAdmin.role, "audit.read");
  const canManageRoles = hasAdminPermission(currentAdmin.role, "users.roles");
  const canAssignFullAdminAccounts = currentAdmin.role === "super_admin";
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [users, totalUsers, recentActions, adminAssignments, legacyAdmins, recentProfiles] = await Promise.all([
    getUsers(before),
    getTotalUsers(),
    canReadAudit ? getRecentAdminActions() : Promise.resolve({ rows: [], ok: false }),
    readAdminRows<{ user_id: string }>(
      "/rest/v1/admin_role_assignments?select=user_id&role=neq.user&limit=5000",
      { cache: "no-store" },
    ),
    readAdminRows<{ id: string }>(
      "/rest/v1/profiles?select=id&role=eq.admin&limit=5000",
      { cache: "no-store" },
    ),
    readAdminRows<{ id: string }>(
      `/rest/v1/profiles?select=id&created_at=gte.${encodeURIComponent(thirtyDaysAgo)}&limit=5000`,
      { cache: "no-store" },
    ),
  ]);
  const adminCountAvailable = adminAssignments.ok && legacyAdmins.ok;

  const adminRows = adminAssignments.ok ? adminAssignments.rows : [];
  const legacyAdminRows = legacyAdmins.ok ? legacyAdmins.rows : [];
  const adminIds = new Set([
    ...adminRows.map((row) => row.user_id),
    ...legacyAdminRows.map((row) => row.id),
  ]);
  const adminCount = adminIds.size;
  const recentCount = recentProfiles.ok ? recentProfiles.rows.length : 0;
  const oldestLoaded = users.rows[users.rows.length - 1]?.created_at ?? null;
  const olderHref =
    users.ok && users.rows.length === PAGE_SIZE && oldestLoaded ? buildUsersHref({ before: oldestLoaded }) : null;
  const newerHref = before ? buildUsersHref({}) : null;

  return (
    <Container className="space-y-8 py-10 text-right">
      <section className="space-y-3">
        <h1 className="text-3xl font-bold text-brand-gold">إدارة المستخدمين</h1>
        <p className="max-w-3xl leading-8 arabic-muted">
          {canManageRoles ? "عرض وإدارة المستخدمين والأدوار المسموح بها" : "عرض بيانات المستخدمين دون صلاحيات تعديل الأدوار"}
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm arabic-muted">إجمالي المستخدمين</p>
          <strong className="text-3xl text-brand-gold">{totalUsers ?? "غير متاح"}</strong>
        </Card>
        <Card>
          <p className="text-sm arabic-muted">مسجلون خلال 30 يومًا</p>
          <strong className="text-3xl text-brand-gold">{recentProfiles.ok ? recentCount : "غير متاح"}</strong>
        </Card>
        <Card>
          <p className="text-sm arabic-muted">عدد الأدمن</p>
          <strong className="text-3xl text-brand-gold">{adminCountAvailable ? adminCount : "غير متاح"}</strong>
        </Card>
      </section>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl text-brand-gold">قائمة المستخدمين</h2>
            <p className="text-sm arabic-muted">
              ابحث، صفِّ النتائج، وغيّر الأدوار بأمان.
            </p>
          </div>
          <span className="rounded-full bg-brand-gold/10 px-3 py-1 text-xs text-brand-gold">
            {totalUsers === null
              ? `حتى ${PAGE_SIZE} مستخدم في الدفعة`
              : `${users.rows.length.toLocaleString("ar-EG-u-nu-latn")} من ${totalUsers.toLocaleString("ar-EG-u-nu-latn")} مستخدم`}
          </span>
        </div>
        {!users.ok ? (
          <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">
            تعذر تحميل قائمة المستخدمين. لا يعني ذلك أنه لا يوجد مستخدمون؛ أعد المحاولة أو راجع صحة النظام.
          </p>
        ) : (
          <UsersTable
            users={users.rows}
            currentAdminId={currentAdmin.id}
            canManageRoles={canManageRoles}
            canAssignFullAdminAccounts={canAssignFullAdminAccounts}
          />
        )}
        {users.ok ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-gold/10 pt-3 text-xs arabic-muted">
            <span>
              {totalUsers === null
                ? `الدفعة تعرض ${users.rows.length.toLocaleString("ar-EG-u-nu-latn")} مستخدم، وتعذر قراءة الإجمالي من قاعدة البيانات.`
                : `الدفعة تعرض ${users.rows.length.toLocaleString("ar-EG-u-nu-latn")} من ${totalUsers.toLocaleString("ar-EG-u-nu-latn")} مستخدم، مرتبين بالأحدث تسجيلًا.`}
            </span>
            <span className="flex items-center gap-3">
              {newerHref ? (
                <Link href={newerHref} className="text-brand-gold hover:underline">
                  الأحدث ←
                </Link>
              ) : null}
              {olderHref ? (
                <Link href={olderHref} className="text-brand-gold hover:underline">
                  الأقدم من هذه الدفعة ←
                </Link>
              ) : null}
            </span>
          </div>
        ) : null}
      </Card>

      <RolePermissionsMatrix />

      {canReadAudit && (
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl text-brand-gold">آخر إجراءات الإدارة</h2>
            <p className="text-sm arabic-muted">
              سجل مختصر لتغييرات الصلاحيات والإجراءات الحساسة.
            </p>
          </div>
          <span className="text-xs arabic-muted">
            {recentActions.ok ? `${recentActions.rows.length} إجراء` : "غير متاح"}
          </span>
        </div>
        {!recentActions.ok ? (
          <p role="alert" className="py-6 text-center text-red-200/85">
            تعذر قراءة سجل الإجراءات.
          </p>
        ) : recentActions.rows.length === 0 ? (
          <p className="py-6 text-center arabic-muted">
            لا توجد إجراءات مسجلة حتى الآن.
          </p>
        ) : (
          <div className="space-y-2">
            {recentActions.rows.map(action => (
              <div
                key={action.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-gold/10 bg-black/15 px-4 py-3"
              >
                <div>
                  <p className="text-sm text-brand-cream">{action.action}</p>
                  <p className="text-xs arabic-muted">
                    {action.actor_user_id
                      ? `المستخدم: ${action.actor_user_id}`
                      : "إجراء عام"}
                  </p>
                </div>
                <time
                  className="text-xs text-brand-cream/50"
                  dateTime={action.created_at}
                >
                  {formatAdminDateTime(action.created_at, { locale: "ar-EG-u-nu-latn" })}
                </time>
              </div>
            ))}
          </div>
        )}
      </Card>
      )}
    </Container>
  );
}
