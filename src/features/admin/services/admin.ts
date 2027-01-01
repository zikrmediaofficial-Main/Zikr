import { cache } from 'react';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { markTiming, timeStep, type RouteTiming } from '@/lib/observability/route-timing';
import {
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
  resolveAdminRoleState,
  type AdminRoleUnresolvedReason,
} from '@/features/admin/services/permissions';
import { cacheAdminAccess, readCachedAdminAccess } from '@/features/admin/services/admin-access-cache';
import { readVerifiedUser } from '@/lib/auth/verified-user-header';
import { carriesSessionCookie, decideAdminAnonymous } from '@/lib/auth/admin-anonymous-destination';

export type AdminProfile = {
  id: string;
  email?: string;
  display_name: string | null;
  role: AdminRole;
};

/**
 * نتيجة التحقق من وصول المشرف.
 *
 * anonymous  = لا جلسة، فالمكان الطبيعي هو تسجيل الدخول.
 * ok         = قرأنا الدور فعلًا.
 * unavailable = تعذّرت قراءة الدور أو الملف الشخصي. هذه ليست رفضًا ولا منحًا:
 *               لا نعرف، ولهذا تُعرض للمستخدم صفحة خطأ صريحة بزر إعادة محاولة،
 *               ولا يُحوَّل إلى /profile كأن الصلاحية سُحبت منه.
 */
export type AdminAccess =
  | { status: 'ok'; profile: AdminProfile }
  | { status: 'anonymous' }
  | { status: 'unavailable'; reason: AdminRoleUnresolvedReason };

/**
 * Resolved once per request, not once per caller.
 *
 * One /admin render used to resolve the same session three times: the layout's requireAdmin(),
 * the page's requireAdminPermission(), and any server component that asks for the current
 * profile. Each resolution is four sequential round trips (createClient, auth.getUser, the
 * profiles row, the role assignment), so the panel paid twelve network waits before it rendered
 * anything - on a page measured at 36 seconds with an admin session and 0.58 seconds anonymously,
 * where only the first of those four calls happens.
 *
 * cache() keys on the arguments, so API routes that pass their own timing object still get their
 * own entry and keep their per-route measurements.
 */
async function resolveAdminAccess(timing?: RouteTiming): Promise<AdminAccess> {
  let supabase: Awaited<ReturnType<typeof createClient>>;
  let user: { id: string; email?: string } | null = null;
  // Read once, outside the try: a failure to read request headers is not an auth failure, and the
  // guard's own verification below is the fallback for it.
  let requestHeaders: Awaited<ReturnType<typeof headers>> | null = null;
  try {
    requestHeaders = await headers();
  } catch {
    requestHeaders = null;
  }

  try {
    supabase = await timeStep(timing, 'createClient', async () => createClient());
    // The proxy verified this session on this request and forwarded who it was. Reading that is a
    // header lookup; re-verifying it is a second network round trip, and this path already makes
    // four in sequence. When the header is absent - an older build, a route the matcher does not
    // cover, a proxy that could not read the session - the guard verifies for itself exactly as it
    // did before, so this can only ever remove a wait, never a check.
    const forwarded = readVerifiedUser((name) => requestHeaders?.get(name) ?? null);
    if (forwarded) {
      markTiming(timing, 'verified_by_middleware');
      user = { id: forwarded.id, email: forwarded.email };
    } else {
      const { data } = await timeStep(timing, 'getUser', async () => supabase.auth.getUser());
      user = data?.user ?? null;
    }
  } catch (error) {
    console.error('[admin] auth lookup failed; access cannot be resolved:', error);
    return { status: 'unavailable', reason: 'auth_lookup_failed' };
  }

  if (!user) return { status: 'anonymous' };

  // The session is verified above on every request. What is cached here is the
  // role it resolved to, which changes only when someone changes it: see
  // admin-access-cache.ts for why the TTL is the backstop and invalidation is
  // explicit.
  const cached = readCachedAdminAccess(user.id);
  if (cached) {
    markTiming(timing, 'profile_cached');
    return { status: 'ok', profile: { ...cached, email: user.email ?? cached.email } };
  }

  const { data: profile, error: profileError } = await timeStep(timing, 'profile', async () => supabase
    .from('profiles')
    .select('id, display_name, role')
    .eq('id', user.id)
    .single());

  if (profileError) {
    // A signed-in account we cannot read is not a visitor; it is an unknown.
    console.error('[admin] profile lookup failed; access cannot be resolved:', profileError);
    return { status: 'unavailable', reason: 'profile_query_failed' };
  }
  if (!profile) {
    console.error('[admin] signed-in account has no profiles row; access cannot be resolved:', user.id);
    return { status: 'unavailable', reason: 'profile_lookup_failed' };
  }

  const { data: assignment, error: assignmentError } = await timeStep(timing, 'assignment', async () => supabase
    .from('admin_role_assignments')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle());

  if (assignmentError) {
    console.error('[admin] delegated role lookup failed; access cannot be resolved:', assignmentError);
    return { status: 'unavailable', reason: 'assignment_lookup_failed' };
  }

  const resolution = resolveAdminRoleState(profile.role, assignment?.role, false);
  if (resolution.status === 'unresolved') {
    console.error('[admin] delegated role could not be resolved:', resolution.reason);
    return { status: 'unavailable', reason: resolution.reason };
  }

  const resolved: AdminProfile = { ...profile, email: user.email, role: resolution.role };
  cacheAdminAccess(resolved);

  return { status: 'ok', profile: resolved };
}

export const getAdminAccess = cache(resolveAdminAccess);

/**
 * للقراءة والعرض فقط (مركز القيادة، لوحة الأمان، لوحة التحكم).
 * البوابات تستخدم getAdminAccess حتى لا يتحول فشل القراءة إلى قرار صلاحية.
 */
export async function getCurrentProfile(): Promise<AdminProfile | null> {
  const access = await getAdminAccess();
  return access.status === 'ok' ? access.profile : null;
}

async function requestedAdminPath(): Promise<string> {
  const requestHeaders = await headers();
  const requestedPath = requestHeaders.get('x-zikr-pathname');
  return requestedPath === '/admin' || requestedPath?.startsWith('/admin/') ? requestedPath : '/admin';
}

async function requireAuthenticatedAdminProfile(): Promise<AdminProfile> {
  const access = await getAdminAccess();

  if (access.status === 'unavailable') {
    // Never a lower privilege and never a silent redirect: say what happened and
    // offer the same page again. The reason travels for support, not for the user.
    const nextPath = await requestedAdminPath();
    redirect(`/access-unavailable?next=${encodeURIComponent(nextPath)}&reason=${access.reason}`);
  }
  if (access.status === 'anonymous') {
    const nextPath = await requestedAdminPath();
    // A session cookie this guard could not resolve is the proxy and the page disagreeing, and
    // carrying `next` back into /admin is what made that disagreement a loop the browser refused.
    // See admin-anonymous-destination.ts for the measurement and the two cases.
    const cookieStore = await cookies();
    const decision = decideAdminAnonymous({
      carriesSession: carriesSessionCookie(cookieStore.getAll().map((cookie) => cookie.name)),
    });
    if (decision === 'login') redirect('/auth/login');
    redirect(`/auth/login?next=${encodeURIComponent(nextPath)}`);
  }
  return access.profile;
}

/**
 * A real denial sends the admin to an admin page that names the permission.
 *
 * It used to send them to /profile?error=admin_permission_required, which put a signed-in admin
 * on the member profile with a raw token and no way to tell a denial from a downgrade. Three
 * measurement passes read that redirect as the panel silently losing a role.
 */
async function redirectToDenied(permission: string): Promise<never> {
  const nextPath = await requestedAdminPath();
  redirect(`/access-unavailable?next=${encodeURIComponent(nextPath)}&reason=denied&permission=${encodeURIComponent(permission)}`);
}

export async function requireAdminPermission(permission: AdminPermission) {
  const profile = await requireAuthenticatedAdminProfile();
  if (!hasAdminPermission(profile.role, permission)) {
    // A real denial, and it says so: the account is readable and the role is known.
    await redirectToDenied(permission);
  }
  return profile;
}

export async function requireAnyAdminPermission(permissions: readonly AdminPermission[]) {
  const profile = await requireAuthenticatedAdminProfile();
  if (!permissions.some((permission) => hasAdminPermission(profile.role, permission))) {
    await redirectToDenied(permissions.join(" or "));
  }
  return profile;
}

/**
 * Backward-compatible guard for existing admin pages.
 * New code should prefer `requireAdminPermission(...)` with the narrowest
 * permission required by the page/action.
 */
export async function requireAdmin() {
  return requireAdminPermission('admin.access');
}

export async function requireAdminPermissionApi(permission: AdminPermission, timing?: RouteTiming): Promise<
  | { ok: true; profile: AdminProfile }
  | { ok: false; status: 401 | 403 | 503; error: string }
> {
  const access = await getAdminAccess(timing);
  if (access.status === 'unavailable') {
    console.error('[admin] API access could not be resolved:', access.reason);
    return { ok: false, status: 503, error: 'admin_access_unavailable' };
  }
  if (access.status === 'anonymous') return { ok: false, status: 401, error: 'Unauthorized' };
  if (!hasAdminPermission(access.profile.role, permission)) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }
  return { ok: true, profile: access.profile };
}

/**
 * Backward-compatible API guard with optional scoped permission.
 * Existing routes keep `admin.access`; hardened routes can request the
 * narrowest permission required by the endpoint.
 */
export async function requireAdminApi(permission: AdminPermission = 'admin.access', timing?: RouteTiming) {
  return requireAdminPermissionApi(permission, timing);
}

/**
 * A second permission for a profile this request has already resolved.
 *
 * A route that needs two permissions used to call the guard a second time, and a
 * guard call resolves the session from scratch: createClient, auth.getUser, the
 * profiles row and then the role assignment, four sequential round trips. The
 * second answer is a lookup on the role the first call already returned, so it
 * needs no resolution of its own, and on a Worker whose authenticated path is
 * already the expensive one that saving is the whole point.
 *
 * The shape matches the guard so callers keep their existing error handling. It
 * is deliberately NOT for step-up checks: requireAdminStepUpApi is a fresh
 * authorization on purpose and must keep resolving for itself.
 */
export function profilePermission(
  profile: AdminProfile,
  permission: AdminPermission,
): { ok: true; profile: AdminProfile } | { ok: false; status: 403; error: string } {
  return hasAdminPermission(profile.role, permission)
    ? { ok: true, profile }
    : { ok: false, status: 403, error: 'Forbidden' };
}
