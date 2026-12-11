"use client";

import { useState } from "react";

import { downloadQuranAudio, isQuranAudioDownloaded } from "@/features/quran/services/offline-audio";

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arabicNumber = (value: number) =>
  String(value).split("").map((digit) => AR_DIGITS[Number(digit)] ?? digit).join("");

type Props = {
  reciterCode: string;
  reciterNameAr: string;
  reciterNameEn: string;
  baseUrl: string;
  isEnglish: boolean;
  /** Measured on 2026-12-11: 114 files, 1,718,021,595 bytes for this reciter. */
  totalSizeLabel: string;
};

type Phase = "idle" | "confirming-metered" | "running" | "done" | "stopped";

/**
 * The whole Quran for one reciter, on the device.
 *
 * The audio belongs to mp3quran and is streamed from their servers; this copies it into the
 * reader's own storage and nothing is kept on our side. 1.6 GB is a deliberate act, so it is
 * one explicit button that says the size, it prefers Wi-Fi, it asks the browser for
 * persistent storage, and it says plainly that the browser can still evict the files.
 */
export function QuranFullDownload({
  reciterCode,
  reciterNameAr,
  reciterNameEn,
  baseUrl,
  isEnglish,
  totalSizeLabel,
}: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [done, setDone] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const reciterName = isEnglish ? reciterNameEn : reciterNameAr;

  const metered = () => {
    const connection = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
    if (!connection) return false;
    return connection.saveData === true || (connection.type ? connection.type !== "wifi" : false);
  };

  const run = async () => {
    setPhase("running");
    setMessage(null);
    setDone(0);

    let persistent = false;
    try {
      if (navigator.storage?.persist) persistent = await navigator.storage.persist();
    } catch {
      persistent = false;
    }

    let completed = 0;
    for (let surah = 1; surah <= 114; surah += 1) {
      const url = `${baseUrl.replace(/\/$/, "")}/${String(surah).padStart(3, "0")}.mp3`;
      try {
        if (!(await isQuranAudioDownloaded(surah, reciterCode))) {
          await downloadQuranAudio(url, surah, reciterCode);
        }
        completed += 1;
        setDone(completed);
      } catch {
        setPhase("stopped");
        setMessage(
          isEnglish
            ? `Stopped at surah ${surah}. ${completed} of 114 are saved; press the button again to continue from where it stopped.`
            : `توقف عند السورة ${arabicNumber(surah)}. تم حفظ ${arabicNumber(completed)} من ${arabicNumber(114)}، واضغط الزر مرة أخرى ليكمل من حيث توقف.`,
        );
        return;
      }
    }

    setPhase("done");
    setMessage(
      persistent
        ? isEnglish
          ? "All 114 surahs are on this device and the browser agreed to keep them."
          : "تم حفظ السور الـ١١٤ على هذا الجهاز، ووافق المتصفح على الاحتفاظ بها."
        : isEnglish
          ? "All 114 surahs are on this device, but the browser did not promise to keep them. It can clear them when storage runs low; if that happens, download again from this page."
          : "تم حفظ السور الـ١١٤ على هذا الجهاز، لكن المتصفح لم يتعهد بالاحتفاظ بها. قد يحذفها عند ضيق المساحة، وحينها أعد التنزيل من هذه الصفحة.",
    );
  };

  const start = () => {
    if (metered()) {
      setPhase("confirming-metered");
      return;
    }
    void run();
  };

  return (
    <section className="rounded-2xl border border-brand-gold/20 bg-black/20 p-4">
      <h2 className="text-lg font-bold text-brand-gold">
        {isEnglish ? "The whole Quran, on this device" : "المصحف كاملًا على هذا الجهاز"}
      </h2>
      <p className="mt-2 text-sm leading-7 text-brand-cream/70">
        {isEnglish
          ? `${reciterName}, 114 surahs, ${totalSizeLabel}. Downloads over Wi-Fi, stored on your device only, and you can remove it at any time.`
          : `بصوت ${reciterName}، ${arabicNumber(114)} سورة، ${totalSizeLabel}. التنزيل على الواي فاي، ويُحفظ على جهازك فقط، ويمكنك حذفه في أي وقت.`}
      </p>

      {phase === "confirming-metered" ? (
        <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-100">
          <p>
            {isEnglish
              ? `You are not on Wi-Fi. ${totalSizeLabel} of data will be used.`
              : `أنت لست على الواي فاي. سيُستهلك ${totalSizeLabel} من بياناتك.`}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void run()} className="rounded-full bg-brand-gold px-4 py-2 text-sm font-bold text-black">
              {isEnglish ? "Download anyway" : "نزّل على أي حال"}
            </button>
            <button type="button" onClick={() => setPhase("idle")} className="rounded-full border border-brand-cream/30 px-4 py-2 text-sm text-brand-cream/80">
              {isEnglish ? "Cancel" : "إلغاء"}
            </button>
          </div>
        </div>
      ) : null}

      {phase === "running" ? (
        <p className="mt-3 text-sm font-semibold text-brand-cream/80" aria-live="polite">
          {isEnglish
            ? `Downloading: ${done} of 114 surahs`
            : `جارٍ التنزيل: ${arabicNumber(done)} من ${arabicNumber(114)} سورة`}
        </p>
      ) : null}

      {message ? (
        <p className={`mt-3 text-sm leading-7 ${phase === "stopped" ? "text-amber-200" : "text-brand-cream/70"}`}>{message}</p>
      ) : null}

      {phase === "idle" || phase === "confirming-metered" || phase === "stopped" || phase === "done" ? (
        <button
          type="button"
          onClick={start}
          disabled={phase === "confirming-metered"}
          className="mt-3 rounded-full bg-brand-gold px-5 py-2.5 text-sm font-bold text-black disabled:opacity-50"
        >
          {isEnglish
            ? `Download all 114 surahs (${totalSizeLabel})`
            : `نزّل السور الـ${arabicNumber(114)} (${totalSizeLabel})`}
        </button>
      ) : null}
    </section>
  );
}
