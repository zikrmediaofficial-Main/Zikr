"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { LessonAudioExample } from "@/lib/content/lessons";
import { quranAyahAudioUrl, resolveQuranVideoReciter } from "@/features/videos/services/quran-reciter";

function pickMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const candidate of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {
      // Some WebViews expose MediaRecorder and throw from isTypeSupported.
    }
  }
  return null;
}

/**
 * Read the drill out loud and hear it back beside the reciter.
 *
 * The comparison is the point: a person cannot hear their own madd or qalqalah
 * from a recording alone, so the reciter's ayah and their own take sit in one
 * panel and can be played back to back. The recording stays in the page and is
 * never uploaded, which is what a person practising on their own expects.
 */
export function LessonRecorder({ example }: { example?: LessonAudioExample }) {
  const [supported, setSupported] = useState(true);
  const [recording, setRecording] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [comparing, setComparing] = useState(false);
  const [unplayable, setUnplayable] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const reference = useRef<HTMLAudioElement | null>(null);
  const own = useRef<HTMLAudioElement | null>(null);

  // everyayah is already in the media-src policy; the quranicaudio mirror serves
  // the same files but is not, and a blocked audio tag fails silently.
  const referenceUrl = useMemo(() => {
    if (!example) return null;
    try {
      const reciter = {
        ...resolveQuranVideoReciter("Husary"),
        baseUrl: "https://everyayah.com/data/Husary_64kbps",
      };
      return quranAyahAudioUrl(reciter, example.surah, example.ayah);
    } catch {
      return null;
    }
  }, [example]);

  useEffect(() => {
    setSupported(typeof MediaRecorder !== "undefined" && Boolean(pickMimeType()));
    return () => {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = () => {
    recorder.current?.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setRecording(false);
  };

  const start = async () => {
    setError("");
    setUnplayable(false);
    setComparing(false);
    own.current?.pause();
    reference.current?.pause();
    const mimeType = pickMimeType();
    if (!mimeType) {
      setError("المتصفح مش بيدعم التسجيل. جرّب من كروم أو سفاري.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      chunks.current = [];
      const instance = new MediaRecorder(media, { mimeType });
      instance.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      instance.onstop = () => {
        const blob = new Blob(chunks.current, { type: mimeType });
        setUrl((current) => {
          if (current) URL.revokeObjectURL(current);
          return URL.createObjectURL(blob);
        });
      };
      recorder.current = instance;
      instance.start();
      setRecording(true);
    } catch {
      setError("محتاج إذن الميكروفون عشان تسجل. افتح الإذن من إعدادات المتصفح وجرب تاني.");
      setRecording(false);
    }
  };

  /** Plays the reciter's ayah, then the person's own take, without a gap. */
  const compare = async () => {
    const ref = reference.current;
    const mine = own.current;
    if (!ref || !mine) return;
    setComparing(true);
    try {
      ref.currentTime = 0;
      await ref.play();
    } catch {
      setComparing(false);
      setError("المتصفح منع التشغيل التلقائي. اضغط تشغيل التلاوة الأول.");
    }
  };

  /**
   * A recorder can hand back a file the same browser refuses to decode (an old
   * WebView that mangles its own mp4 fallback, for one). Without this the panel
   * showed a player that simply never played and said nothing.
   */
  const onOwnUnplayable = () => {
    setComparing(false);
    setError("");
    setUnplayable(true);
  };

  const onReferenceEnded = () => {
    const mine = own.current;
    if (!mine) {
      setComparing(false);
      return;
    }
    mine.currentTime = 0;
    void mine.play().catch(onOwnUnplayable);
  };

  return (
    <section className="rounded-2xl border border-brand-gold/30 bg-white p-5">
      <h2 className="text-lg font-bold text-[#8a6828]">سجّل التمرين</h2>
      <p className="mt-1 text-sm leading-7 text-brand-emeraldDeep/80">
        اقرأ التمرين بصوتك، وبعدين اسمع التلاوة وتسجيلك واحد ورا التاني. التسجيل بيفضل على جهازك،
        مش بيترفع ولا بيتحفظ على السيرفر.
      </p>

      {referenceUrl ? (
        <audio ref={reference} src={referenceUrl} preload="none" onEnded={onReferenceEnded} className="hidden" />
      ) : null}

      {!supported ? (
        <p className="mt-3 text-xs leading-6 text-brand-emeraldDeep/60">المتصفح ده مش بيدعم التسجيل الصوتي.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (recording ? stop() : void start())}
            className={`min-h-11 rounded-full px-5 text-sm font-bold transition-colors ${
              recording ? "bg-[#a33a2a] text-white hover:bg-[#8c3223]" : "bg-brand-gold text-black hover:bg-[#e1c27d]"
            }`}
          >
            {recording ? "إيقاف التسجيل" : url ? "سجّل تاني" : "ابدأ التسجيل"}
          </button>
          {recording ? <span className="text-xs text-[#a33a2a]">جاري التسجيل…</span> : null}
        </div>
      )}

      {error ? <p className="mt-2 text-xs leading-6 text-[#8c3223]">{error}</p> : null}

      {url && unplayable ? (
        <div role="alert" className="mt-3 rounded-xl border border-[#a33a2a]/30 bg-[#a33a2a]/5 p-3">
          <p className="text-sm leading-7 text-[#8c3223]">
            التسجيل ما اتحفظش كويس وما قدرناش نشغّله على المتصفح ده.
          </p>
          <button
            type="button"
            onClick={() => void start()}
            className="mt-2 min-h-11 rounded-full bg-brand-gold px-5 text-sm font-bold text-black transition-colors hover:bg-[#e1c27d]"
          >
            سجّل تاني
          </button>
          <p className="mt-2 text-[11px] leading-6 text-brand-emeraldDeep/55">لو اتكرر، جرّب من كروم أو سفاري.</p>
        </div>
      ) : url ? (
        <div className="mt-3 rounded-xl border border-[#0e4b45]/12 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-brand-emeraldDeep/85">تسجيلك</span>
            {referenceUrl ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const ref = reference.current;
                    if (!ref) return;
                    own.current?.pause();
                    ref.currentTime = 0;
                    void ref.play().catch(() => setError("المتصفح منع التشغيل التلقائي. جرّب تاني."));
                  }}
                  className="min-h-9 rounded-full border border-[#0e4b45]/25 px-3 text-xs text-brand-emeraldDeep/80 transition-colors hover:border-brand-gold/60"
                >
                  اسمع التلاوة
                </button>
                <button
                  type="button"
                  onClick={() => void compare()}
                  disabled={comparing}
                  className="min-h-9 rounded-full border border-brand-gold/60 bg-brand-gold/15 px-3 text-xs font-bold text-[#8a6828] transition-colors hover:bg-brand-gold/25 disabled:opacity-50"
                >
                  {comparing ? "بيشتغل…" : "التلاوة وبعدها تسجيلك"}
                </button>
              </div>
            ) : null}
          </div>
          <audio
            ref={own}
            src={url}
            controls
            onEnded={() => setComparing(false)}
            onPause={() => setComparing(false)}
            onError={onOwnUnplayable}
            className="mt-2 w-full"
          />
          <p className="mt-2 text-[11px] leading-6 text-brand-emeraldDeep/55">
            قارن المد والقلقلة والوقف بين الاتنين. التقييم بالسمع، مفيش درجة آلية.
          </p>
        </div>
      ) : null}
    </section>
  );
}
