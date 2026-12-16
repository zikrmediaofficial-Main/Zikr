"use client";

import { useState } from "react";

import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import { LAYL_EPISODES, LAYL_PROGRAM_TITLE } from "@/features/videos/data/layl-program";
import { buildLaylEpisodeRequestBody, laylEpisodeAfter } from "@/features/videos/services/layl-program-schedule";

/**
 * «الحلقة التالية» for ليل.
 *
 * The list is eight episodes in the repo, and until now the end of it was silent: the weekly
 * scheduler simply returns null and nothing is generated or said. This button says the end in
 * advance - «٥ متبقية» on the control, «انتهت القائمة» instead of a control when it is over - so
 * nobody presses something that quietly does nothing.
 *
 * It calls the same builder the studio's programme panel calls, so the two screens cannot send
 * different requests for the same episode, and it posts to the existing create route rather than a
 * second generator.
 */
const STATUS_LABEL_AR: Record<string, string> = {
  pending: "قيد الانتظار",
  processing: "قيد المعالجة",
  completed: "مكتمل",
  failed: "فشل",
  retry_wait: "إعادة المحاولة لاحقًا",
  cancelled: "ملغى",
};

export function NextLaylEpisodeButton({
  latestEpisodeNumber,
  existingRequest,
}: {
  latestEpisodeNumber: number | null;
  existingRequest: { id: string; status: string; episodeNumber: number } | null;
}) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string }>({ kind: "idle" });

  const lastNumber = LAYL_EPISODES[LAYL_EPISODES.length - 1]?.number ?? 0;
  const next = laylEpisodeAfter(latestEpisodeNumber);
  const remaining = Math.max(0, lastNumber - (latestEpisodeNumber ?? 0));

  // Pressed twice, or pressed after the scheduler already made it: say so and link to the row that
  // exists. A second request for the same episode is a duplicate the queue cannot resolve.
  if (existingRequest) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-[11px] text-amber-200/85">
        الحلقة {existingRequest.episodeNumber} موجودة بالفعل — {STATUS_LABEL_AR[existingRequest.status] ?? existingRequest.status}
        <a href={"/admin/video/requests/" + existingRequest.id} className="text-brand-gold hover:underline">
          فتح الطلب
        </a>
      </span>
    );
  }

  if (!next) {
    return (
      <span className="text-[11px] text-brand-cream/45">
        انتهت قائمة ليل عند الحلقة {latestEpisodeNumber ?? lastNumber} — لا حلقة تالية في القائمة.
      </span>
    );
  }

  async function createNext() {
    if (!next) return;
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/admin/videos/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildLaylEpisodeRequestBody(next, next.script)),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; nextPath?: string };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) {
        setState({ kind: "error", text: payload.error || "تعذر إرسال الحلقة إلى محرك الإنتاج." });
        return;
      }
      setState({ kind: "done", text: "اتسجل طلب الحلقة " + next.number + ": " + next.title });
    } catch (error) {
      setState({ kind: "error", text: error instanceof Error ? error.message : "تعذر إنشاء طلب الحلقة." });
    }
  }

  if (state.kind === "done") {
    return <span className="text-[11px] text-emerald-300">{state.text} — ستظهر في الطابور.</span>;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void createNext()}
        disabled={state.kind === "busy"}
        className="rounded-lg border border-brand-gold/25 px-2.5 py-1 text-[11px] text-brand-gold hover:bg-brand-gold/10 disabled:opacity-50"
        title={LAYL_PROGRAM_TITLE + " — " + next.title}
      >
        {state.kind === "busy"
          ? "جارٍ الإرسال…"
          : "الحلقة التالية " + next.number + " (" + remaining + " متبقية)"}
      </button>
      {state.kind === "error" ? <span className="text-[11px] text-red-300">{state.text}</span> : null}
    </span>
  );
}
