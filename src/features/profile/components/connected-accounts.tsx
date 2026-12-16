import "server-only";

import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { getCreatorTikTokAccount, CREATOR_TIKTOK_SCOPES } from "@/features/social/services/creator-tiktok-credentials";

/**
 * A creator's own publishing account.
 *
 * The card is a server component that reads the session itself, so the user id
 * never travels through the page as a prop or a query value: the row it reads is
 * always the signed-in reader's own. Nothing here can be pointed at someone else
 * by editing a URL.
 */
export async function ConnectedAccountsCard() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) return null;

  let account = null;
  let readFailed = false;
  try {
    account = await getCreatorTikTokAccount(user.id);
  } catch {
    readFailed = true;
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl text-brand-gold">الحسابات المتصلة</h2>
          <p className="mt-1 text-xs leading-6 text-brand-cream/50">
            حسابك على TikTok يُربط بحسابك أنت، ولا يراه أو ينشر عليه أحد غيرك.
          </p>
        </div>
        <span
          className={
            "rounded-full border px-3 py-1 text-[11px] " +
            (account
              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200/85"
              : "border-brand-gold/20 bg-brand-gold/5 text-brand-cream/55")
          }
        >
          {account ? (account.publishReady ? "مربوط — النشر ممنوح" : "مربوط — النشر غير ممنوح") : "غير مربوط"}
        </span>
      </div>

      {readFailed ? (
        <p role="status" className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm leading-7 text-brand-cream/65">
          تعذر قراءة حالة الربط الآن. لم يُغيَّر شيء في حسابك، وأعد المحاولة بعد قليل.
        </p>
      ) : account ? (
        <div className="space-y-3 text-sm leading-7 text-brand-cream/70">
          <div className="grid gap-2 sm:grid-cols-2">
            <p>
              <span className="text-brand-cream/45">الحساب: </span>
              {account.accountName ?? account.accountId}
            </p>
            <p>
              <span className="text-brand-cream/45">الصلاحيات الممنوحة: </span>
              <span dir="ltr">{account.grantedScopes.join(", ") || "غير معلنة"}</span>
            </p>
          </div>
          {account.publishReady ? null : (
            <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-amber-100/80">
              هذا الربط لا يمنح النشر بعد. الصلاحيات الناقصة:{" "}
              <span dir="ltr">{account.missingScopes.join(", ")}</span>. أعد الربط من الزر أدناه للموافقة عليها.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/profile/tiktok/connect"
              className="rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
            >
              إعادة الربط
            </a>
            <form action="/api/profile/tiktok/disconnect" method="post">
              <button
                type="submit"
                className="rounded-lg border border-red-400/25 px-3 py-1.5 text-xs text-red-200/85 hover:bg-red-400/10"
              >
                فصل الحساب
              </button>
            </form>
          </div>
          <p className="text-[11px] leading-5 text-brand-cream/35">
            رمز التجديد محفوظ على الخادم وحده، ولا يُعرض هنا ولا يُشارك مع أي طرف. فصل الحساب يحذفه.
          </p>
        </div>
      ) : (
        <div className="space-y-3 text-sm leading-7 text-brand-cream/70">
          <p>لم تربط حساب TikTok بعد. الربط يطلب صلاحية قراءة اسم الحساب، وصلاحية النشر عليه.</p>
          <p className="text-[11px] leading-5 text-brand-cream/35" dir="ltr">
            {CREATOR_TIKTOK_SCOPES.join(", ")}
          </p>
          <a
            href="/api/profile/tiktok/connect"
            className="inline-block rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
          >
            ربط حساب TikTok
          </a>
        </div>
      )}
    </Card>
  );
}
