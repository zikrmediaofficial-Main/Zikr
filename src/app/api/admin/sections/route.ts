import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdminApi } from '@/features/admin/services/admin';
import { readBoundedJsonBody } from '@/lib/request/bounded-json-body';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { runPostCommitAudit } from '@/features/admin/services/post-commit-audit';
import { supabaseServerAdminRequest } from '@/lib/supabase/server';
import { CATALOG_ITEMS, SECTION_SHELF_HREFS, getCatalogItemKey } from '@/lib/navigation/catalog';
import { bumpD1CacheVersion } from '@/lib/cache-version-d1';
import { isWorkerRuntime } from '@/lib/content-read-cache-d1';

export const dynamic = 'force-dynamic';

const SECTION_KEYS = new Set([
  ...CATALOG_ITEMS.map((item) => getCatalogItemKey(item.href)),
  ...SECTION_SHELF_HREFS.map(getCatalogItemKey),
  "youtube",
]);
const SETTINGS_KEY = 'section_visibility';

type Visibility = Record<string, boolean>;

function defaultOrder(): string[] {
  return CATALOG_ITEMS.map((item) => getCatalogItemKey(item.href));
}

function normalizeOrder(input: unknown): string[] {
  const valid = new Set([...defaultOrder(), ...SECTION_SHELF_HREFS.map(getCatalogItemKey)]);
  const stored = Array.isArray(input)
    ? input.filter((key): key is string => typeof key === "string" && valid.has(key))
    : [];
  const unique = [...new Set(stored)];
  return [...unique, ...defaultOrder().filter((key) => !unique.includes(key))];
}

function defaultVisibility(): Visibility {
  return Object.fromEntries([...SECTION_KEYS].map((key) => [key, true]));
}

function normalizeVisibility(input: unknown): Visibility {
  const normalized = defaultVisibility();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return normalized;
  for (const [key, value] of Object.entries(input)) {
    if (SECTION_KEYS.has(key) && typeof value === 'boolean') normalized[key] = value;
  }
  return normalized;
}

async function readSettings(): Promise<{ visibility: Visibility; order: string[] }> {
  const rows = await supabaseServerAdminRequest<Array<{ value?: unknown }>>(
    `/rest/v1/site_settings?key=eq.${SETTINGS_KEY}&select=value&limit=1`,
  );
  const row = rows?.[0]?.value;
  if (row && typeof row === "object" && !Array.isArray(row)) {
    const value = row as { visibility?: unknown; order?: unknown };
    return {
      visibility: normalizeVisibility(value.visibility ?? row),
      order: normalizeOrder(value.order),
    };
  }
  return { visibility: defaultVisibility(), order: defaultOrder() };
}

/**
 * Move the Worker's page-cache token from a section save.
 *
 * revalidateTag retires Next's own data cache; it does not touch the pages the Worker has stored,
 * and those are keyed on the D1 version token. The publisher owns that token for content and never
 * runs for a section save, so without this the cached section directory keeps the old navigation
 * until the TTL expires - a day. Only in the Worker: getCloudflareContext outside it starts a local
 * workerd instance, so the call is guarded and a save that cannot reach D1 still saves, saying so.
 */
async function bumpPublicPageCacheVersion(): Promise<{ bumped: boolean; version: string | null; reason?: string }> {
  if (!isWorkerRuntime()) return { bumped: false, version: null, reason: "not the Worker runtime" };
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return await bumpD1CacheVersion(env as unknown as Record<string, unknown>);
  } catch (error) {
    return { bumped: false, version: null, reason: error instanceof Error ? error.message : String(error) };
  }
}

export async function GET() {
  const auth = await requireAdminApi('sections.manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json(await readSettings(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/admin/sections] GET error:', error);
    return NextResponse.json({ error: 'تعذر قراءة إعدادات الأقسام' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminApi('sections.manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const bodyResult = await readBoundedJsonBody(request, 8 * 1024);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { error: bodyResult.error },
        { status: bodyResult.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const body = bodyResult.value && typeof bodyResult.value === 'object' && !Array.isArray(bodyResult.value)
      ? bodyResult.value as { visibility?: unknown; order?: unknown }
      : {};
    const previous = await readSettings();
    const submittedVisibility = body.visibility && typeof body.visibility === 'object' && !Array.isArray(body.visibility)
      ? body.visibility : {};
    const visibility = normalizeVisibility({ ...previous.visibility, ...submittedVisibility });
    const presentedKeys = new Set(defaultOrder());
    const hiddenShelfOrder = previous.order.filter((key) => !presentedKeys.has(key));
    const order = normalizeOrder(Array.isArray(body.order) ? [...body.order, ...hiddenShelfOrder] : previous.order);
    await supabaseServerAdminRequest('/rest/v1/site_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: SETTINGS_KEY, value: { visibility, order }, updated_at: new Date().toISOString() }),
    });
    revalidateTag('site-setting:section_visibility', 'max');
    const cache = await bumpPublicPageCacheVersion();
    if (!cache.bumped) {
      // Not a failed save: the settings are stored. What did not happen is the retirement of the
      // stored pages, and saying nothing here is how the old navigation survived a save before.
      console.error(`[api/admin/sections] saved, but the page-cache token did not move (${cache.reason ?? "unknown"}): the section directory keeps serving the previous visibility until it does.`);
    }
    const auditRecorded = await runPostCommitAudit(
      () => recordAdminAuditEvent({
      action: "admin.sections.visibility.update",
      permission: "sections.manage",
      resourceType: "site_settings",
      resourceId: SETTINGS_KEY,
      metadata: {
        enabled: Object.values(visibility).filter(Boolean).length,
        disabled: Object.values(visibility).filter(value => !value).length,
        cacheBumped: cache.bumped,
      },
      }),
      (auditError) => console.error("[api/admin/sections] audit event failed after committed mutation:", auditError),
    );
    return NextResponse.json(
      {
        ok: true,
        visibility,
        order,
        auditRecorded,
        cacheBumped: cache.bumped,
        cacheVersion: cache.version,
        ...(cache.bumped ? {} : { warning: 'اتحفظ، لكن كاش الصفحات ماحصلوش تحديث: التنقل هيفضل زي ما هو لحد ما يتحدث لوحده.' }),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/admin/sections] POST error:', error);
    return NextResponse.json({ error: 'تعذر حفظ إعدادات الأقسام' }, { status: 500 });
  }
}
