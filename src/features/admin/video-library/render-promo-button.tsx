"use client";

import { useState } from "react";

import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";

/**
 * «أعد رندر الفيلم» — the control that produces a promo from the studio.
 *
 * It calls the dispatch route and reports what came back. The render itself runs in CI, because the
 * renderer needs Pillow and ffmpeg; the button's job is to start it and say what happened, not to
 * pretend the file appeared. A failure is shown with its reason, which is the whole point of having
 * the control here instead of a workflow page.
 */
export function RenderPromoButton({ slug }: { slug: string }) {
  const [state, setState] = useState<{
    kind: "idle" | "busy" | "done" | "error";
    text?: string;
    runUrl?: string;
  }>({ kind: "idle" });

  async function start() {
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/admin/videos/promo-render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      if (redirectToAdminStepUp(response)) return;
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        runUrl?: string;
      };
      if (!response.ok || !payload.ok) {
        setState({ kind: "error", text: payload.error || "تعذر بدء الرندر." });
        return;
      }
      setState({ kind: "done", runUrl: payload.runUrl });
    } catch (error) {
      setState({ kind: "error", text: error instanceof Error ? error.message : "تعذر الوصول إلى الخادم." });
    }
  }

  if (state.kind === "error") {
    return (
      <span className="text-[11px] leading-6 text-red-200/85">
        {state.text}
      </span>
    );
  }

  if (state.kind === "done") {
    return (
      <span className="text-[11px] leading-6 text-emerald-200/85">
        بدأ التشغيل.{" "}
        {state.runUrl ? (
          <a href={state.runUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">
            تابع التشغيل
          </a>
        ) : null}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={state.kind === "busy"}
      className="text-[11px] text-brand-cream/55 underline decoration-dotted hover:text-brand-gold disabled:opacity-50"
    >
      {state.kind === "busy" ? "يبدأ الرندر…" : "أعد رندر الفيلم"}
    </button>
  );
}
