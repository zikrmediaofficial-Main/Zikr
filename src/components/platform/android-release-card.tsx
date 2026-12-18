"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { isInAppClient } from "@/lib/native-app";
import { LocaleLink as Link } from "@/components/layout/locale-link";

type AppVersion = {
  version?: string;
  tag?: string;
  apkUrl?: string;
  aabUrl?: string;
  releaseUrl?: string;
  publishedAt?: string | null;
  name?: string;
  aabName?: string | null;
  sha256Url?: string | null;
};

export default function AndroidReleaseCard({ variant = "card" }: { variant?: "card" | "strip" } = {}) {
  const { isEnglish } = useLanguage();
  const [release, setRelease] = useState<AppVersion | null>(null);
  // A boolean, not the server's text: the message is ours to write in the reader's language,
  // and a raw error string from the API was being rendered into the page verbatim.
  const [loadFailed, setLoadFailed] = useState(false);
  const [inApp, setInApp] = useState(false);
  // The version block is fetched in the browser. Rendering it before hydration
  // finishes would make the first client render differ from the server HTML
  // (React #418), so it only appears once the component has mounted.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { setInApp(isInAppClient()); }, []);

  useEffect(() => {
    let mounted = true;
    fetch("/api/app-version", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Android release unavailable");
        const data = (await response.json()) as AppVersion;
        if (mounted) setRelease(data);
      })
      .catch(() => {
        if (mounted) setLoadFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (inApp) return null;

  // The homepage carries one app touchpoint, not three: the same live release
  // links, without the signing-identity warnings, which belong on /platform
  // where the full card already renders them.
  if (variant === "strip") {
    return (
      <section
        id="android-download"
        className="scroll-mt-24 rounded-2xl border border-brand-gold/20 bg-brand-emerald/10 p-5 sm:p-6"
        aria-labelledby="android-download-title"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0" dir={isEnglish ? "ltr" : "rtl"}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">
              {isEnglish ? "OFFICIAL ANDROID APP" : "تطبيق Android الرسمي"}
            </p>
            <h2 id="android-download-title" className="mt-1 text-xl font-bold text-brand-gold">
              {isEnglish ? "ZIKR for Android" : "تطبيق ذِكرٌ لنظام Android"}
              {mounted && release ? (
                <span className="ms-2 align-middle font-mono text-sm font-normal text-[#3d4a45]">
                  {release.version ?? release.tag}
                </span>
              ) : null}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[#3d4a45]">
              {isEnglish
                ? "The latest stable build, published after signature and SHA-256 checks."
                : "أحدث إصدار مستقر، يُنشر بعد التحقق من التوقيع والبصمات."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" dir={isEnglish ? "ltr" : "rtl"}>
            <a
              href={(mounted ? release?.apkUrl : undefined) ?? "/api/download/android"}
              className="inline-flex items-center justify-center rounded-full bg-brand-gold px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-brand-gold/90"
            >
              {isEnglish ? "Download APK" : "تنزيل APK"}
            </a>
            <a
              href={(mounted ? release?.aabUrl : undefined) ?? "/api/download/android/aab"}
              className="inline-flex items-center justify-center rounded-full border border-brand-gold/30 px-4 py-2.5 text-sm font-semibold text-brand-gold transition-colors hover:bg-brand-gold/10"
            >
              AAB
            </a>
            <Link
              href="/platform"
              className="inline-flex items-center justify-center rounded-full border border-brand-gold/20 px-4 py-2.5 text-sm text-[#74551a] transition-colors hover:bg-brand-gold/10"
            >
              {isEnglish ? "Release details" : "تفاصيل الإصدار"}
            </Link>
            {release?.releaseUrl ? (
              <a
                href={release.releaseUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center justify-center rounded-full border border-brand-gold/20 px-4 py-2.5 text-xs text-[#74551a] transition-colors hover:bg-brand-gold/10"
              >
                {isEnglish ? "Release notes" : "ملاحظات الإصدار"}
              </a>
            ) : null}
            {release?.sha256Url ? (
              <a
                href={release.sha256Url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center justify-center rounded-full border border-brand-gold/20 px-4 py-2.5 text-xs text-[#74551a] transition-colors hover:bg-brand-gold/10"
              >
                SHA-256
              </a>
            ) : null}
          </div>
        </div>
        {loadFailed ? (
          <p className="mt-3 text-sm text-warn">
            {isEnglish ? "Could not load the Android release details." : "تعذّر تحميل تفاصيل إصدار Android."}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section
      id="android-download"
      className="scroll-mt-24 rounded-2xl border border-brand-gold/20 bg-brand-emerald/10 p-8 text-center space-y-4"
      aria-labelledby="android-download-title"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-gold/70">
        {isEnglish ? "OFFICIAL ANDROID APP" : "تطبيق Android الرسمي"}
      </p>
      <h2 id="android-download-title" className="text-2xl font-bold text-brand-gold">
        {isEnglish ? "Download ZIKR for Android" : "حمّل تطبيق ذِكرٌ لنظام Android"}
      </h2>
      <p className="text-brand-cream/70 leading-7">
        {isEnglish
          ? "Downloads always point to the latest stable release after signature, source-commit and SHA-256 verification. APK is for direct installation; AAB is for store distribution."
          : "يتم توجيه التنزيل تلقائيًا إلى أحدث إصدار مستقر بعد التحقق من التوقيع ومعرّف نسخة الشفرة المصدرية وبصمات SHA-256. ملف APK للتثبيت المباشر، وAAB للنشر عبر المتاجر."}
      </p>

      {/* The app identity changed on 2026-12-10: the original keystore is gone and the owner
          declared a new signing certificate, so Android refuses to install this build over an
          older one. That is a one-time cost, and it has to be said before the download rather
          than after a failed install.

          The second paragraph says what the uninstall costs. The old copy read as if the only
          price was two taps, while the prayer tracker keeps its marks in the device's local
          storage only (no table, no account copy), so an uninstall that erases app data erases
          them for good. It promises nothing about signing in: only what the account holds comes
          back, and the marks are not on the account. */}
      <div
        className="rounded-xl border border-brand-gold/30 bg-black/20 p-4 text-sm leading-7 text-brand-cream/85 text-start space-y-2"
        dir={isEnglish ? "ltr" : "rtl"}
      >
        <p>
          {isEnglish
            ? "This release carries a new app signing identity. If the copy on your phone is older than 1.1.21, uninstall it once and then install this version. If you are already on 1.1.21, the update installs over it normally with nothing to remove."
            : "هذا الإصدار بهوية توقيع جديدة للتطبيق. إن كانت النسخة المثبتة على جهازك أقدم من ١.١.٢١، فأزلها مرة واحدة ثم ثبّت هذا الإصدار. وإن كنت على ١.١.٢١ بالفعل، فالتحديث يُثبَّت فوقه بشكل عادي من غير إزالة."}
        </p>
        <p className="text-brand-cream/70">
          {isEnglish
            ? "Uninstalling erases what is stored on the phone: the prayers you marked in the tracker, the adhan and alert settings on this device, and your tasbih counts. The prayer marks are not kept on your account, so they cannot be recovered after uninstalling. If you want to keep them, save a copy from the prayer times page before you uninstall."
            : "الإزالة تمسح ما هو محفوظ على الهاتف: سجل الصلوات الذي تسجّله في التطبيق، وإعدادات الأذان والتنبيه على هذا الجهاز، وعدّادات التسبيح. سجل الصلوات لا تُحفظ منه نسخة على حسابك، فلا يمكن استرجاعه بعد الإزالة. إن أردت الاحتفاظ به، احفظ نسخة من صفحة مواقيت الصلاة قبل الإزالة."}
        </p>
      </div>

      {mounted && release ? (
        <div className="grid gap-3 sm:grid-cols-3 text-right" dir="rtl">
          <div className="rounded-xl border border-brand-gold/10 bg-black/15 p-4">
            <p className="text-xs text-brand-cream/35">{isEnglish ? "Version" : "الإصدار"}</p>
            <p className="mt-1 font-mono text-lg text-brand-gold">{release.version ?? release.tag}</p>
          </div>
          <div className="rounded-xl border border-brand-gold/10 bg-black/15 p-4">
            <p className="text-xs text-brand-cream/35">{isEnglish ? "Package" : "الحزمة"}</p>
            <p className="mt-1 text-sm text-brand-cream/70">{release.aabName ?? "APK + AAB"}</p>
          </div>
          <div className="rounded-xl border border-brand-gold/10 bg-black/15 p-4">
            <p className="text-xs text-brand-cream/35">{isEnglish ? "Publication" : "حالة النشر"}</p>
            <p className="mt-1 inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-sm font-medium text-emerald-800">{isEnglish ? "Verified stable release" : "إصدار مستقر موثّق"}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={(mounted ? release?.apkUrl : undefined) ?? "/api/download/android"}
          className="inline-flex items-center justify-center rounded-full bg-brand-gold px-8 py-3 font-bold text-black hover:bg-brand-gold/90 transition-colors"
        >
          {isEnglish ? "Download latest APK" : "تنزيل أحدث APK"}
        </a>
        <a
          href={(mounted ? release?.aabUrl : undefined) ?? "/api/download/android/aab"}
          className="inline-flex items-center justify-center rounded-full border border-brand-gold/30 px-6 py-3 font-bold text-brand-gold hover:bg-brand-gold/10 transition-colors"
        >
          {isEnglish ? "Download AAB" : "تنزيل AAB"}
        </a>
        {release?.releaseUrl ? (
          <a
            href={release.releaseUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center justify-center rounded-full border border-brand-gold/20 px-6 py-3 text-sm text-brand-gold/80 hover:bg-brand-gold/10 transition-colors"
          >
            {isEnglish ? "Release notes" : "ملاحظات الإصدار"}
          </a>
        ) : null}
      </div>

      {release?.sha256Url ? (
        <a
          href={release.sha256Url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-10 items-center justify-center rounded-full border border-brand-gold/20 px-4 py-2 text-xs text-brand-gold/80 underline-offset-4 hover:bg-brand-gold/10 hover:underline"
        >
          {isEnglish ? "Download SHA-256 checksums" : "تحميل ملف بصمات SHA-256"}
        </a>
      ) : null}

      {loadFailed ? (
        <p className="text-sm text-warn">
          {isEnglish ? "Could not load the Android release details." : "تعذّر تحميل تفاصيل إصدار Android."}
        </p>
      ) : (
        <p className="text-xs text-brand-cream/50">
          {isEnglish
            ? "Only published stable files are downloadable. APK/AAB signatures, source provenance and checksums are verified before publication."
            : "لا تُتاح إلا الملفات المنشورة المستقرة. يتم التحقق من توقيع APK/AAB ومصدر البناء والبصمات قبل النشر."}
        </p>
      )}
    </section>
  );
}
