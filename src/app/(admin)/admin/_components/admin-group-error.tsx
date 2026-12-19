"use client";

import { useEffect } from "react";
import { Container } from "@/components/ui/container";
import { LocaleLink as Link } from "@/components/layout/locale-link";

/**
 * One boundary per admin group, so a failing module inside a group does not
 * take the whole panel down. The root admin boundary stays as the last resort.
 */
export function AdminGroupError({
  group,
  title,
  home,
  error,
  reset,
}: {
  group: string;
  title: string;
  home: string;
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(`[admin:${group}] route error:`, error);
  }, [error, group]);

  return (
    <Container className="py-16" dir="rtl">
      <section className="mx-auto max-w-2xl rounded-3xl border border-red-500/20 bg-red-500/5 p-8 text-center">
        <p className="text-xs tracking-[0.2em] text-red-300/55" dir="ltr">
          ADMIN MODULE ERROR · {group}
        </p>
        <h1 className="mt-3 text-2xl font-bold text-brand-gold">تعذر تحميل {title}</h1>
        <p className="mt-3 text-sm leading-7 text-brand-cream/55">
          الوحدة دي وقعت لوحدها، وباقي مركز الإدارة شغال. جرّب تاني، أو ارجع لصفحة الوحدة.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-[11px] text-brand-cream/25" dir="ltr">
            مرجع الخطأ: {error.digest}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-5 py-2.5 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15"
          >
            إعادة المحاولة
          </button>
          <Link
            href={home}
            className="rounded-xl border border-brand-cream/15 px-5 py-2.5 text-sm font-semibold text-brand-cream/70 hover:bg-brand-cream/5"
          >
            رجوع للوحدة
          </Link>
          <Link
            href="/admin"
            className="rounded-xl border border-brand-cream/15 px-5 py-2.5 text-sm font-semibold text-brand-cream/70 hover:bg-brand-cream/5"
          >
            لوحة التحكم
          </Link>
        </div>
      </section>
    </Container>
  );
}
