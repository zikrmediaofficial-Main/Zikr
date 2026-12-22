import "server-only";

import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import {
  CREATOR_PUBLISH_PROVIDERS,
  creatorScopesFor,
  listCreatorPublishAccounts,
  type CreatorPublishAccount,
  type CreatorPublishProvider,
} from "@/features/social/services/creator-publish-accounts";

/**
 * A creator's own publishing accounts, on the three platforms the site publishes to.
 *
 * The card is a server component that reads the session itself, so the user id
 * never travels through the page as a prop or a query value: the rows it reads are
 * always the signed-in reader's own. Nothing here can be pointed at someone else
 * by editing a URL.
 *
 * The three platforms are rendered from one list and one model, because they are
 * equal: same status chip, same account line, same granted scopes, same connect,
 * reconnect and disconnect actions. What differs is only the wording of what the
 * link is for, which is what the copy table below carries.
 */
const PLATFORM_COPY: Record<
  CreatorPublishProvider,
  { name: string; accountLabel: string; description: string }
> = {
  youtube: {
    name: "YouTube",
    accountLabel: "القناة",
    description: "الربط يطلب قراءة قناتك ورفع الفيديو عليها، فينشر عليها وحدها.",
  },
  facebook: {
    name: "Facebook",
    accountLabel: "الصفحة",
    description: "الربط يطلب إدارة منشورات صفحتك؛ ويُربط صفحة واحدة، لأن النشر على أكثر من صفحة بلا اختيار صريح ينشر في المكان الخطأ.",
  },
  tiktok: {
    name: "TikTok",
    accountLabel: "الحساب",
    description: "الربط يطلب قراءة اسم حسابك وصلاحية النشر عليه.",
  },
};

function statusChip(account: CreatorPublishAccount | null) {
  const label = account
    ? account.publishReady
      ? "مربوط — النشر ممنوح"
      : "مربوط — النشر غير ممنوح"
    : "غير مربوط";
  const tone = account
    ? account.publishReady
      ? "border-emerald-600/30 bg-emerald-50 text-emerald-800"
      : "border-amber-600/30 bg-amber-50 text-amber-900"
    : "border-brand-gold/30 bg-brand-gold/5 text-ink-soft";
  return <span className={`rounded-full border px-3 py-1 text-[11px] ${tone}`}>{label}</span>;
}

function PlatformRow({
  provider,
  account,
}: {
  provider: CreatorPublishProvider;
  account: CreatorPublishAccount | null;
}) {
  const copy = PLATFORM_COPY[provider];
  const scopes = creatorScopesFor(provider);
  return (
    <div className="surface-light rounded-xl border border-brand-gold/15 bg-black/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base text-brand-cream" dir="ltr">
            {copy.name}
          </h3>
          <p className="mt-1 text-[11px] leading-5 text-brand-cream/45">{copy.description}</p>
        </div>
        {statusChip(account)}
      </div>

      {account ? (
        <div className="mt-3 space-y-3 text-sm leading-7 text-brand-cream/70">
          <div className="grid gap-2 sm:grid-cols-2">
            <p>
              <span className="text-brand-cream/45">{copy.accountLabel}: </span>
              {account.accountName ?? account.accountId}
            </p>
            <p>
              <span className="text-brand-cream/45">الصلاحيات الممنوحة: </span>
              <span dir="ltr">{account.grantedScopes.join(", ") || "غير معلنة"}</span>
            </p>
          </div>
          {account.publishReady ? null : (
            <p className="rounded-xl border border-amber-600/30 bg-amber-50 p-3 text-amber-900">
              هذا الربط لا يمنح النشر بعد. الصلاحيات الناقصة:{" "}
              <span dir="ltr">{account.missingScopes.join(", ")}</span>. أعد الربط من الزر أدناه للموافقة عليها.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/profile/publish/${provider}/connect`}
              className="rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
            >
              إعادة الربط
            </a>
            <form action={`/api/profile/publish/${provider}/disconnect`} method="post">
              <button
                type="submit"
                className="rounded-lg border border-red-600/30 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50"
              >
                فصل الحساب
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3 text-sm leading-7 text-brand-cream/70">
          <p>
            لم تربط {copy.accountLabel} بعد. الربط يطلب الصلاحيات التي يحتاجها النشر، ولا يطلب أكثر منها.
          </p>
          <p className="text-[11px] leading-5 text-brand-cream/35" dir="ltr">
            {scopes.all.join(", ")}
          </p>
          <a
            href={`/api/profile/publish/${provider}/connect`}
            className="inline-block rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10"
          >
            ربط {copy.accountLabel} على {copy.name}
          </a>
        </div>
      )}
    </div>
  );
}

export async function ConnectedAccountsCard() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) return null;

  let accounts: Record<CreatorPublishProvider, CreatorPublishAccount | null> | null = null;
  let readFailed = false;
  try {
    accounts = await listCreatorPublishAccounts(user.id);
  } catch {
    readFailed = true;
  }

  const connectedCount = accounts
    ? CREATOR_PUBLISH_PROVIDERS.filter((provider) => accounts?.[provider]).length
    : 0;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl text-brand-gold">الحسابات المتصلة</h2>
          <p className="mt-1 text-xs leading-6 text-brand-cream/50">
            حساباتك على YouTube وFacebook وTikTok تُربط بحسابك أنت، ولا يراها أو ينشر عليها أحد غيرك.
          </p>
        </div>
        <span
          className={
            "rounded-full border px-3 py-1 text-[11px] " +
            (connectedCount > 0
              ? "border-emerald-600/30 bg-emerald-50 text-emerald-800"
              : "border-brand-gold/30 bg-brand-gold/5 text-ink-soft")
          }
        >
          {readFailed ? "تعذرت القراءة" : `مربوط ${connectedCount} من ${CREATOR_PUBLISH_PROVIDERS.length}`}
        </span>
      </div>

      {readFailed ? (
        <p role="status" className="rounded-xl border border-amber-600/30 bg-amber-50 p-3 text-sm leading-7 text-amber-900">
          تعذر قراءة حالة الربط الآن. لم يُغيَّر شيء في حسابك، وأعد المحاولة بعد قليل.
        </p>
      ) : (
        <div className="space-y-3">
          {CREATOR_PUBLISH_PROVIDERS.map((provider) => (
            <PlatformRow key={provider} provider={provider} account={accounts?.[provider] ?? null} />
          ))}
        </div>
      )}

      <p className="text-[11px] leading-5 text-brand-cream/35">
        رموز التجديد محفوظة على الخادم وحده، ولا تُعرض هنا ولا تُشارك مع أي طرف. فصل أي حساب يحذف رمزه.
      </p>
    </Card>
  );
}
