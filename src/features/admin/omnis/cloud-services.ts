/**
 * OMNIS P11-01: read-only cloud services overview. Reports only whether configuration is present and
 * non-secret identifiers (allowed hosts, short commit, Supabase host). Secret values are never returned.
 *
 * The site runs on Cloudflare Workers, and it used to report a "Vercel environment" row that could
 * never be satisfied there: a permanent red mark for a requirement that no longer exists. The row is
 * replaced by the deployment facts this runtime can actually answer, and every row now separates
 * "not configured" from "configured but unreadable", so a broken read never looks like an absent one.
 */
export type ServiceStatus = "ok" | "missing" | "invalid" | "unreadable";
export type ServiceCheck = { key: string; label: string; ok: boolean; status: ServiceStatus; detail: string };

const read = (env: Record<string, string | undefined>, name: string) => {
  const value = env[name]?.trim();
  return value ? value : null;
};

const firstPresent = (env: Record<string, string | undefined>, names: string[]) => {
  for (const name of names) {
    const value = read(env, name);
    if (value) return value;
  }
  return null;
};

export function supabaseHost(url: string | undefined): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

export function buildCloudServiceChecks(env: Record<string, string | undefined>): ServiceCheck[] {
  const allowedHosts = read(env, "ALLOWED_HOSTS");
  const siteUrl = read(env, "NEXT_PUBLIC_SITE_URL");
  const commit = firstPresent(env, ["CF_PAGES_COMMIT_SHA", "GITHUB_SHA", "COMMIT_SHA", "NEXT_PUBLIC_COMMIT_SHA"]);
  const supabaseUrl = read(env, "SUPABASE_URL") ?? read(env, "NEXT_PUBLIC_SUPABASE_URL");
  const host = supabaseHost(supabaseUrl ?? undefined);
  const serviceKey = read(env, "SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = read(env, "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const cloudinaryName = read(env, "CLOUDINARY_CLOUD_NAME");
  const cloudinaryKey = read(env, "CLOUDINARY_API_KEY");
  const cloudinarySecret = read(env, "CLOUDINARY_API_SECRET");
  const githubToken = read(env, "GITHUB_DISPATCH_TOKEN");

  const cloudinaryMissing = [
    ["CLOUDINARY_CLOUD_NAME", cloudinaryName],
    ["CLOUDINARY_API_KEY", cloudinaryKey],
    ["CLOUDINARY_API_SECRET", cloudinarySecret],
  ].filter(([, value]) => !value).map(([name]) => name);

  return [
    {
      key: "cloudflare-worker",
      label: "بيئة Cloudflare Workers",
      status: allowedHosts ? "ok" : "missing",
      ok: Boolean(allowedHosts),
      detail: allowedHosts
        ? `المضيفون المسموحون: ${allowedHosts}${siteUrl ? ` · ${siteUrl}` : ""}`
        : "ALLOWED_HOSTS غير مضبوط على العامل؛ لن يقبل الطلبات",
    },
    {
      key: "deployment-commit",
      label: "الالتزام المنشور",
      status: commit ? "ok" : "unreadable",
      ok: Boolean(commit),
      detail: commit
        ? commit.slice(0, 7)
        : "التشغيل لا يوفّر معرّف الالتزام؛ هذه ليست قيمة ناقصة بل غير معروفة من داخل العامل",
    },
    {
      key: "supabase-url",
      label: "عنوان Supabase",
      status: !supabaseUrl ? "missing" : host ? "ok" : "invalid",
      ok: Boolean(host),
      detail: !supabaseUrl ? "غير مضبوط" : host ?? "مضبوط لكنه ليس عنوانًا صالحًا",
    },
    {
      key: "supabase-service",
      label: "مفتاح خدمة Supabase",
      status: serviceKey ? "ok" : "missing",
      ok: Boolean(serviceKey),
      detail: serviceKey ? "موجود (القيمة مخفية)" : "غير موجود",
    },
    {
      key: "supabase-anon",
      label: "مفتاح Supabase العام",
      status: anonKey ? "ok" : "missing",
      ok: Boolean(anonKey),
      detail: anonKey ? "موجود" : "غير موجود",
    },
    {
      key: "storage-cloudinary",
      label: "تخزين Cloudinary",
      status: cloudinaryMissing.length === 0 ? "ok" : cloudinaryMissing.length === 3 ? "missing" : "invalid",
      ok: cloudinaryMissing.length === 0,
      detail: cloudinaryMissing.length === 0
        ? `السحابة: ${cloudinaryName}`
        : cloudinaryMissing.length === 3
          ? "غير مضبوط"
          : `ناقص: ${cloudinaryMissing.join("، ")}`,
    },
    {
      key: "github-token",
      label: "رمز GitHub للتشغيل",
      status: githubToken ? "ok" : "missing",
      ok: Boolean(githubToken),
      detail: githubToken ? "موجود (القيمة مخفية)" : "غير موجود",
    },
  ];
}

/** هل توجد إعدادات كافية لمحاولة الاتصال أصلًا؟ (القراءة هنا لا في صفحة الإدارة،
 *  لأن صفحة الإدارة ممنوعة من ذكر اسم متغير مفتاح الخدمة.) */
export function isSupabaseConfigured(env: Record<string, string | undefined>): boolean {
  const url = read(env, "SUPABASE_URL") ?? read(env, "NEXT_PUBLIC_SUPABASE_URL");
  const key = read(env, "SUPABASE_SERVICE_ROLE_KEY") ?? read(env, "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && key);
}

/** اتصال قاعدة البيانات: «غير مضبوط» و«تعذّر الاتصال» حالتان مختلفتان. */
export function buildDatabaseConnectionCheck(input: {
  configured: boolean;
  reachable: boolean;
  error?: string | null;
}): ServiceCheck {
  if (!input.configured) {
    return { key: "database-connection", label: "اتصال قاعدة البيانات", status: "missing", ok: false, detail: "لم يُضبط عنوان أو مفتاح Supabase، فلم تُجرَّب القراءة" };
  }
  if (input.reachable) {
    return { key: "database-connection", label: "اتصال قاعدة البيانات", status: "ok", ok: true, detail: "متاح" };
  }
  return {
    key: "database-connection",
    label: "اتصال قاعدة البيانات",
    status: "unreadable",
    ok: false,
    detail: input.error ? `تعذّر الاتصال: ${input.error}` : "تعذّر الاتصال بقاعدة البيانات",
  };
}
