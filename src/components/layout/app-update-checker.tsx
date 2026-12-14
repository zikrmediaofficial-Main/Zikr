"use client";

import { useEffect, useState } from "react";
import { resolveAndroidApkDownloadUrl } from "@/features/releases/android-download-url";

const UPDATE_ENDPOINT = "/api/app-version";
const UPDATE_NOTIFICATION_ID = 905107;

type NativeFacade = {
  isNative: boolean;
  getAppInfo: () => Promise<{ version?: string; build?: string }>;
  openExternalUrl: (url: string) => Promise<void>;
  scheduleLocalNotification: (notification: {
    id: number;
    title: string;
    body: string;
  }) => Promise<void>;
};

type VersionResponse = {
  version: string;
  apkUrl: string;
  releaseUrl: string;
  name: string;
};

type UpdaterPlugin = {
  downloadAndInstall: (options: { url: string }) => Promise<{ status: string }>;
  addListener?: (
    event: "progress",
    handler: (data: { percent: number }) => void,
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
};

type UpdateWindow = Window & {
  zikrNative?: NativeFacade;
  Capacitor?: { Plugins?: { ZikrUpdater?: UpdaterPlugin } };
};

function versionParts(value: string) {
  return value
    .replace(/^v/i, "")
    .split(/[.-]/, 3)
    .map(part => Number.parseInt(part, 10) || 0);
}

function isNewerVersion(latest: string, current: string) {
  const next = versionParts(latest);
  const installed = versionParts(current);
  for (let index = 0; index < 3; index += 1) {
    if ((next[index] ?? 0) !== (installed[index] ?? 0)) {
      return (next[index] ?? 0) > (installed[index] ?? 0);
    }
  }
  return false;
}

export function AppUpdateChecker() {
  const [update, setUpdate] = useState<VersionResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [needsPermission, setNeedsPermission] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let started = false;

    const check = async () => {
      const native = (window as UpdateWindow).zikrNative;
      if (!native?.isNative || started || cancelled) return;
      started = true;
      setChecking(true);
      try {
        const [appInfo, response] = await Promise.all([
          native.getAppInfo(),
          fetch(UPDATE_ENDPOINT, { cache: "no-store" }),
        ]);
        if (!response.ok) return;
        const latest = (await response.json()) as VersionResponse;
        const current = appInfo.version ?? "0.0.0";
        if (
          cancelled ||
          !latest.version ||
          !isNewerVersion(latest.version, current)
        ) {
          return;
        }

        setUpdate(latest);
        const notificationKey = `zikr:update-notified:${latest.version}`;
        if (!window.localStorage.getItem(notificationKey)) {
          window.localStorage.setItem(notificationKey, "1");
          await native.scheduleLocalNotification({
            id: UPDATE_NOTIFICATION_ID,
            title: "يتوفر تحديث جديد لتطبيق ذِكر",
            body: `الإصدار ${latest.version} متاح الآن. افتح التطبيق واضغط «تحديث الآن» لتنزيله.`,
          });
        }
      } catch (error) {
        console.warn("[app-update] version check failed", error);
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    const handleNativeReady = () => {
      void check();
    };

    window.addEventListener("zikr:native-ready", handleNativeReady);
    const timer = window.setTimeout(() => void check(), 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("zikr:native-ready", handleNativeReady);
    };
  }, []);

  const handleOpenUpdate = async () => {
    const native = (window as UpdateWindow).zikrNative;
    if (!native || opening || !update) return;

    setOpening(true);
    setOpenError(false);
    try {
      const downloadUrl = resolveAndroidApkDownloadUrl(
        update.apkUrl,
        window.location.origin,
      );
      const updater = (window as UpdateWindow).Capacitor?.Plugins?.ZikrUpdater;
      if (updater) {
        // In-app download and install. Android still shows its own confirmation.
        setNeedsPermission(false);
        setPercent(0);
        const listener = await updater.addListener?.("progress", data =>
          setPercent(data.percent),
        );
        try {
          const result = await updater.downloadAndInstall({ url: downloadUrl });
          if (result.status === "needs-permission") setNeedsPermission(true);
        } finally {
          await listener?.remove();
          setPercent(null);
        }
      } else {
        // Older app builds have no in-app installer: open the download instead.
        await native.openExternalUrl(downloadUrl);
      }
    } catch (error) {
      console.warn("[app-update] failed to open APK URL", error);
      setOpenError(true);
    } finally {
      setOpening(false);
    }
  };

  if (!update || dismissed || checking) return null;

  return (
    <aside
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-lg rounded-2xl border border-brand-gold/40 bg-brand-emeraldDeep p-4 shadow-2xl"
      dir="rtl"
      role="status"
      aria-live="polite"
    >
      <div className="space-y-2">
        <h2 className="text-base font-bold text-brand-gold">
          يتوفر تحديث جديد لتطبيق ذِكر
        </h2>
        <p className="text-sm leading-6 text-brand-cream/75">
          الإصدار {update.version} متاح الآن مع تحسينات وإصلاحات جديدة. اضغط
          «تحديث الآن» لتنزيل النسخة الرسمية.
        </p>
        {needsPermission && (
          <p className="text-sm text-brand-gold" role="status">
            اسمح لتطبيق ذِكر بتثبيت التحديثات من شاشة الإعدادات التي فُتحت، ثم ارجع واضغط «تحديث الآن» مرة أخرى.
          </p>
        )}
        {percent !== null && (
          <p className="text-sm text-brand-cream/75" role="status">
            جارٍ تنزيل التحديث... {percent}%
          </p>
        )}
        {openError && (
          <p className="text-sm text-red-200" role="alert">
            تعذر فتح تنزيل التحديث داخل التطبيق. استخدم{" "}
            <a
              href={update.releaseUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="underline underline-offset-2"
            >
              رابط التنزيل البديل
            </a>{" "}
            لتنزيل APK يدويًا.
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            className="rounded-lg bg-brand-gold px-4 py-2 text-sm font-semibold text-brand-emeraldDeep transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold disabled:cursor-wait disabled:opacity-60"
            onClick={() => void handleOpenUpdate()}
            disabled={opening}
            aria-busy={opening}
          >
            {opening ? "جارٍ تنزيل التحديث..." : "تحديث الآن"}
          </button>
          <button
            type="button"
            className="rounded-lg border border-brand-cream/20 px-4 py-2 text-sm text-brand-cream/75 transition hover:border-brand-gold/50 hover:text-brand-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
            onClick={() => setDismissed(true)}
          >
            لاحقًا
          </button>
        </div>
      </div>
    </aside>
  );
}
