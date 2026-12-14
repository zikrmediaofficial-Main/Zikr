"use client";

import { claimChunkReload, chunkIdentity } from "@/lib/chunk-reload-guard";

import { useEffect } from "react";
import { Container } from "@/components/ui/container";
import { LocaleLink as Link } from "@/components/layout/locale-link";

// A failed chunk is not a rendering error: reset() re-renders the same tree and never asks the
// browser for the missing file again, so the retry button does nothing. For that case the retry
// reloads the page.
const CHUNK_ERROR = /Loading chunk|ChunkLoadError|Importing a module script failed|error loading dynamically imported module/i;

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkFailed = CHUNK_ERROR.test(error?.message ?? "");
  // A failed chunk needs the browser to fetch the file again, which reset() cannot do; anything else is a
  // render error that reset() handles. Named rather than inline so the boundary contract can point at it.
  const retry = () => {
    if (chunkFailed && claimChunkReload(chunkIdentity(error))) {
      window.location.reload();
      return;
    }
    reset();
  };

  useEffect(() => {
    // The digest is what a person can read off the screen, so the console line carries it first:
    // the report of a failure and the screen that showed it then have one string in common.
    console.error("[admin] route error", {
      digest: error.digest ?? null,
      message: error.message,
      chunkFailed,
    });
  }, [error]);

  return (
    <Container className="py-16" dir="rtl">
      <section className="mx-auto max-w-2xl rounded-3xl border border-red-500/20 bg-red-500/5 p-8 text-center">
        <p className="text-xs tracking-[0.2em] text-red-300/55">ADMIN ERROR</p>
        <h1 className="mt-3 text-2xl font-bold text-brand-gold">تعذر تحميل وحدة الإدارة</h1>
        <p className="mt-3 text-sm leading-7 text-brand-cream/55">
          {chunkFailed
            ? "تعذر تحميل جزء من وحدة الإدارة، وغالبًا انقطع الاتصال أثناء التحميل. إعادة المحاولة تعيد تحميل الصفحة كاملة."
            : "حدث خطأ غير متوقع أثناء تحميل الصفحة. يمكنك إعادة المحاولة دون مغادرة مركز الإدارة."}
        </p>
        {error.digest ? <p className="mt-3 font-mono text-[11px] text-brand-cream/25" dir="ltr">مرجع الخطأ: {error.digest}</p> : null}
        <button
          type="button"
          onClick={retry}
          className="mt-6 rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-5 py-2.5 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15"
        >
          إعادة المحاولة
        </button>
        <nav aria-label="روابط استرداد مركز الإدارة" className="mt-5 flex flex-wrap justify-center gap-2">
          {[
            ["/admin/health", "صحة النظام"],
            ["/admin/automation", "التشغيل والفيديو"],
            ["/admin/seo", "SEO والبيانات الاجتماعية"],
            ["/admin/audio/adhan", "مكتبة الصوت"],
            ["/", "الصفحة الرئيسية"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg border border-brand-gold/15 px-3 py-2 text-xs text-brand-gold/80 hover:border-brand-gold/30 hover:text-brand-gold">
              {label}
            </Link>
          ))}
        </nav>
      </section>
    </Container>
  );
}
