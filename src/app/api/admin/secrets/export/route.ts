// resource-gate: cost requests=1 bytes=20000
//
// One request reads the whole store and returns it as one file. The byte figure is an upper
// bound, not a measurement: the store is 77 keys today, so the file cannot approach 20 KB, and
// the headroom is deliberate for when the registry grows. Stated as a bound rather than a
// precise number because nobody has measured a real export of a larger store.
import { NextResponse } from "next/server";

import { requireAdminApi } from "@/features/admin/services/admin";
import { getTrustedAuthOrigin } from "@/lib/auth-enhanced";
import { SECRET_REGISTRY } from "@/lib/secrets/secret-registry";
import { buildSecretsExport, exportFilename, type ExportEntry } from "@/lib/secrets/secret-export";
import { envValue } from "@/lib/secrets/env-value";
import { readAllStoredSecrets } from "@/lib/secrets/secret-resolver";
import { vaultRest } from "@/lib/secrets/vault-rest";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * The plaintext export of every key: the copy that survives the project.
 *
 * This route produces the most dangerous file the system can make, so every
 * guard here is deliberate:
 *
 *   - an admin session with settings.manage, and nothing less;
 *   - re-authentication immediately before the download: the password, or a
 *     sign-in that happened in the last five minutes. An hours-old session is
 *     not enough, because a stolen cookie would otherwise be enough;
 *   - the same-origin check plus the session cookie's SameSite policy, so a
 *     cross-site form cannot trigger it;
 *   - the file exists in memory for the response and nowhere else: no row, no
 *     bucket, no temp file, no log line;
 *   - no-store on the response, and a timestamped filename so two exports never
 *     overwrite each other;
 *   - one audit row saying that an export happened, when, and how many keys.
 *     Never which keys, never a value.
 */
const REAUTH_WINDOW_SECONDS = 5 * 60;

function noStore(body: string, status: number): NextResponse {
  return new NextResponse(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store, no-cache, must-revalidate, private, max-age=0",
      "cdn-cache-control": "no-store",
      pragma: "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/** How many seconds ago this session last proved it was him. */
async function secondsSinceAuthentication(supabase: SupabaseClient): Promise<number | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const payload = token.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      amr?: { method?: string; timestamp?: number }[];
    };
    const stamps = (json.amr ?? []).map((entry) => entry.timestamp).filter((value): value is number => Boolean(value));
    if (stamps.length === 0) return null;
    return Math.max(0, Math.floor(Date.now() / 1000) - Math.max(...stamps));
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const guard = await requireAdminApi("settings.manage");
  if (!guard.ok) return noStore("غير مصرح.", guard.status);

  // A cross-site form never carries the session cookie, and this closes the rest.
  const origin = request.headers.get("origin");
  if (origin && origin !== getTrustedAuthOrigin(request)) {
    return noStore("طلب من أصل غير معروف.", 403);
  }

  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "");
  const supabase = await createClient();

  let reauthenticated = false;
  const email = guard.profile.email ?? "";
  if (password && email) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    reauthenticated = !error;
  }
  if (!reauthenticated) {
    const age = await secondsSinceAuthentication(supabase);
    reauthenticated = age !== null && age <= REAUTH_WINDOW_SECONDS;
  }
  if (!reauthenticated) {
    return noStore(
      "قبل التصدير يجب تأكيد هويتك الآن: أدخل كلمة المرور، أو سجّل الدخول من جديد ثم أعد المحاولة خلال خمس دقائق.",
      401,
    );
  }

  const stored = await readAllStoredSecrets();
  const entries: ExportEntry[] = [];
  for (const definition of SECRET_REGISTRY) {
    const fromStore = stored.get(definition.key);
    if (fromStore !== undefined) {
      entries.push({ key: definition.key, value: fromStore, source: "stored" });
      continue;
    }
    const fromHost = envValue(definition.key);
    if (fromHost) entries.push({ key: definition.key, value: fromHost, source: "environment" });
  }

  const now = new Date();
  const body = buildSecretsExport(entries, now);

  // Names and counts only. The row must never say which keys, and never a value.
  await vaultRest("admin_secret_exports", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([{ actor: guard.profile.id, key_count: entries.length, format: "env-text" }]),
  }).catch(() => undefined);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(now)}"`,
      "cache-control": "no-store, no-cache, must-revalidate, private, max-age=0",
      "cdn-cache-control": "no-store",
      pragma: "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}
