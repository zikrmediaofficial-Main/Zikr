// resource-gate: cost requests=2 bytes=90000
// Two reads, both needed to name what is about to be deleted: the session's user, then that
// user's own publish-account row. The bytes are the served HTML for a page this shape,
// measured on 2026-12-29 against comparable card pages (82,697 for /access-unavailable,
// 92,782 for /kids/adventures), and resource-usage.mjs corrects the number once this ships.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { pageMetadata } from "@/lib/site";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { getRequestLocale } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { loginHrefFor } from "@/lib/auth/login-path";
import {
  getCreatorPublishAccount,
  isCreatorPublishProvider,
  type CreatorPublishProvider,
} from "@/features/social/services/creator-publish-accounts";

/**
 * The screen between "فصل الحساب" and the deletion.
 *
 * The card on /profile used to POST straight to the disconnect route, so the row
 * was gone the moment the button was pressed. That is the wrong shape for an
 * action that throws away the only copy of a token: the reader deserves to see
 * what is about to be deleted, named, before it happens - and a reviewer asking
 * how a user disconnects needs a screen that says it, not a JavaScript dialog.
 *
 * Nothing is deleted here. This page only reads the account it is about, from the
 * session's own row, and renders a form that posts to the same disconnect route
 * the button used to hit.
 */

const PROVIDER_LABEL: Record<CreatorPublishProvider, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  tiktok: "TikTok",
};

const copy = {
  ar: {
    metaTitle: "فصل الحساب",
    metaDescription: "تأكيد فصل حساب النشر عن حسابك في منصة ذِكر، وما الذي يُحذف عند التأكيد.",
    heading: (provider: string) => `فصل حساب ${provider}`,
    lead: "لن يُحذف شيء حتى تضغط «تأكيد الفصل». هذه هي الفرصة الأخيرة للرجوع.",
    whatTitle: "ما الذي سيُحذف عند التأكيد",
    whatItems: (scopes: string, account: string) => [
      "رمز الوصول المحفوظ على الخادم، وهو ما يسمح للمنصة بالنشر على حسابك. لا نحتفظ بنسخة أخرى منه.",
      `الصلاحيات المسجّلة لهذا الحساب: ${scopes}`,
      `اسم الحساب ومعرّفه المسجّل: ${account}`,
      "أي بيانات أداء مخزّنة عن هذا الحساب.",
    ],
    keepsTitle: "ما الذي لن يتغيّر",
    keepsItems: [
      "الفيديوهات المنشورة على المنصة تبقى كما هي، ولا يُحذف منها شيء.",
      "لن تُحذف بيانات حسابك على المنصة نفسها؛ لإدارة ما تحتفظ به، استخدم إعداداتها.",
    ],
    revokeNote:
      "قبل الحذف تطلب ذِكرٌ من المنصة إلغاء تصريح التطبيق حتى يختفي من قائمة التطبيقات المصرّح لها عندك، وإن تعذّر ذلك أخبرناك بعد الحذف.",
    confirm: "تأكيد الفصل",
    cancel: "إلغاء",
    afterNote: "بعد التأكيد تعود إلى صفحة حسابك، ويظهر لك هناك تأكيد أن الربط أُزيل.",
  },
  en: {
    metaTitle: "Disconnect account",
    metaDescription: "Confirm disconnecting a publishing account from your ZIKR account, and what is deleted.",
    heading: (provider: string) => `Disconnect ${provider}`,
    lead: "Nothing is deleted until you press Confirm. This is the last point to turn back.",
    whatTitle: "What confirming deletes",
    whatItems: (scopes: string, account: string) => [
      "The access token stored on the server, which is what lets the platform publish to your account. We keep no other copy of it.",
      `The permissions recorded for this account: ${scopes}`,
      `The recorded account name and id: ${account}`,
      "Any performance data stored for this account.",
    ],
    keepsTitle: "What does not change",
    keepsItems: [
      "Videos already published on the platform stay exactly as they are; none of them is deleted.",
      "Your data on the platform itself is untouched; to manage what it holds, use its own settings.",
    ],
    revokeNote:
      "Before deleting, ZIKR asks the platform to revoke the app's authorisation so that it leaves your list of authorised apps there; if that could not be done, we say so afterwards.",
    confirm: "Confirm disconnect",
    cancel: "Cancel",
    afterNote: "After confirming you return to your profile page, which shows that the connection was removed.",
  },
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ provider: string }>;
}): Promise<Metadata> {
  const { provider } = await params;
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: `/profile/connections/${provider}/disconnect`,
    noindex: true,
  });
}

export default async function DisconnectConfirmPage({
  params,
}: {
  params: Promise<{ provider: string }>;
}) {
  const { provider } = await params;
  if (!isCreatorPublishProvider(provider)) notFound();

  const locale = await getRequestLocale();
  const text = copy[locale];
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) redirect(loginHrefFor(`/profile/connections/${provider}/disconnect`, locale));

  const account = await getCreatorPublishAccount(user.id, provider);
  if (!account) redirect("/profile");

  const name = PROVIDER_LABEL[provider];
  const scopes = account.grantedScopes.length > 0 ? account.grantedScopes.join(", ") : "—";
  const accountLine = account.accountName ?? account.accountId;

  return (
    <Container className="max-w-2xl py-12" dir={locale === "en" ? "ltr" : "rtl"}>
      <article aria-labelledby="disconnect-title" className="space-y-6">
        <header className="space-y-3 text-center">
          <h1 id="disconnect-title" className="text-3xl font-bold text-brand-gold">
            {text.heading(name)}
          </h1>
          <p className="mx-auto max-w-xl leading-8 arabic-muted">{text.lead}</p>
        </header>

        <Card className="space-y-5 p-6 leading-8">
          <h2 className="text-xl font-semibold text-brand-gold">{text.whatTitle}</h2>
          <ul className="list-disc space-y-2 pe-6 arabic-muted">
            {text.whatItems(scopes, accountLine).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-brand-gold/15 pt-5">
            <h2 className="text-xl font-semibold text-brand-gold">{text.keepsTitle}</h2>
            <ul className="list-disc space-y-2 pe-6 arabic-muted">
              {text.keepsItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <p className="rounded-xl border border-brand-gold/25 bg-brand-gold/5 p-4 text-sm leading-7 arabic-muted">
            {text.revokeNote}
          </p>

          <form
            action={`/api/profile/publish/${provider}/disconnect`}
            method="post"
            className="flex flex-wrap items-center gap-3 border-t border-brand-gold/15 pt-5"
          >
            <button
              type="submit"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-red-600/40 bg-red-600/10 px-5 py-3 font-semibold text-red-700 transition hover:bg-red-600/20"
            >
              {text.confirm}
            </button>
            <Link
              href="/profile"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-brand-gold/25 px-5 py-3 font-semibold text-brand-gold transition hover:bg-brand-gold/10"
            >
              {text.cancel}
            </Link>
          </form>

          <p className="text-xs leading-6 arabic-muted">{text.afterNote}</p>
        </Card>
      </article>
    </Container>
  );
}
