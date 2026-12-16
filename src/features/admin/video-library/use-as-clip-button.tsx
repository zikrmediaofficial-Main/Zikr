"use client";

import { useState } from "react";

import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";

/**
 * «استخدمه» — put a campaign film on the clip shelf, where the studio can pick it.
 *
 * It registers the SILENT master, not the voiced film, and that is not a shortcut: the clip table
 * requires `audio_muted is true`, because a clip is footage that goes under another video's narration.
 * A voiced promo carrying its own recitation is a finished video, not a scene.
 *
 * The button never renders as a dead control. When the silent master is not there it says what is
 * missing instead of offering a click that cannot work, and it never pretends the film is usable
 * before the upload has run.
 */
export function UseAsClipButton({
  title,
  publicId,
  silentUrl,
  width,
  height,
  durationSeconds,
}: {
  title: string;
  publicId: string | null;
  silentUrl: string | null;
  width: number;
  height: number;
  durationSeconds: number;
}) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string }>({ kind: "idle" });

  if (!publicId || !silentUrl) {
    return (
      <span className="text-[11px] text-brand-cream/35">
        «استخدمه» بعد الرفع: النسخة الصامتة هي التي تُسجَّل كمقطع، ولا وجود لها بعد.
      </span>
    );
  }

  async function register() {
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/admin/video-clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category: "general",
          audience: "general",
          videoUrl: silentUrl,
          cloudinaryPublicId: publicId + "-silent",
          width,
          height,
          durationSeconds,
          sourceKind: "owned_original",
          rightsLicense: "ZIKR-ORIGINAL",
          rightsEvidence:
            "Rendered in-house by tools/promo-renderer and uploaded by scripts/upload-promo-library.mjs. " +
            "Silent master: no third-party footage, music or narration appears in it.",
          audioMuted: true,
        }),
      });
      if (redirectToAdminStepUp(response)) return;
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setState({ kind: "error", text: payload.error || "تعذر تسجيل المقطع." });
        return;
      }
      setState({ kind: "done" });
    } catch (error) {
      setState({ kind: "error", text: error instanceof Error ? error.message : "تعذر تسجيل المقطع." });
    }
  }

  if (state.kind === "done") {
    return <span className="text-[11px] text-emerald-300">أُضيف إلى مكتبة المقاطع — يظهر الآن في خطوة المشهد.</span>;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void register()}
        disabled={state.kind === "busy"}
        className="rounded-lg border border-brand-gold/25 px-2.5 py-1 text-[11px] text-brand-gold hover:bg-brand-gold/10 disabled:opacity-50"
      >
        {state.kind === "busy" ? "جارٍ التسجيل…" : "استخدمه كمقطع"}
      </button>
      {state.kind === "error" ? <span className="text-[11px] text-red-300">{state.text}</span> : null}
    </span>
  );
}
