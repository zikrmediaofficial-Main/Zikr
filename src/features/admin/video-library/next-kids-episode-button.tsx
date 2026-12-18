"use client";

import { useState } from "react";

import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import { buildKidsSeriesEpisode } from "@/features/videos/data/kids-story-factory";

/**
 * «الحلقة التالية» for قصص الأطفال.
 *
 * The kids factory is procedural: sequence N maps to a season, a series and an episode number, and
 * when the four series run out it starts the next season from the same four. That never ends, which
 * is why there is no remaining count here - but it also means "next" can quietly mean «الموسم ٥» of
 * stories that read like season one. So the card states what the next sequence will make, in full,
 * before the button is pressed.
 *
 * Same idempotency as ليل: if the next sequence already has a request in any state, the button is a
 * sentence and a link, not a second request.
 */
const STATUS_LABEL_AR: Record<string, string> = {
  pending: "قيد الانتظار",
  processing: "قيد المعالجة",
  completed: "مكتمل",
  failed: "فشل",
  retry_wait: "إعادة المحاولة لاحقًا",
  cancelled: "ملغى",
};

export function NextKidsEpisodeButton({
  latestSequence,
  existingRequest,
}: {
  latestSequence: number | null;
  existingRequest: { id: string; status: string; sequence: number } | null;
}) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string }>({ kind: "idle" });
  const sequence = (latestSequence ?? 0) + 1;
  const episode = buildKidsSeriesEpisode(sequence);

  if (existingRequest) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-[11px] text-amber-200/85">
        الحلقة {existingRequest.sequence} موجودة بالفعل — {STATUS_LABEL_AR[existingRequest.status] ?? existingRequest.status}
        <a href={"/admin/video/requests/" + existingRequest.id} className="text-brand-gold hover:underline">
          فتح الطلب
        </a>
      </span>
    );
  }

  async function createNext() {
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/admin/videos/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: episode.title,
          description: episode.description,
          category: "other",
          narration: episode.text,
          content: {
            renderer: "template",
            workflow: "kids-series",
            audience: "kids",
            factorySequence: sequence,
            sourceId: episode.sourceId,
            seriesId: episode.seriesId,
            seriesTitle: episode.seriesTitle,
            seasonNumber: episode.seasonNumber,
            episodeNumber: episode.episodeNumber,
            learningObjective: episode.learningObjective,
            ageGroup: episode.ageGroup,
            visualTheme: episode.visualTheme,
            generationMode: episode.generationMode,
            contentFormat: "series_episode",
            videoFormat: "vertical",
            resolution: "1080x1920",
            language: "ar",
          },
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; nextPath?: string };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) {
        setState({ kind: "error", text: payload.error || "تعذر إرسال الحلقة إلى محرك الإنتاج." });
        return;
      }
      setState({ kind: "done", text: "اتسجل طلب الحلقة " + sequence + ": " + episode.title });
    } catch (error) {
      setState({ kind: "error", text: error instanceof Error ? error.message : "تعذر إنشاء طلب الحلقة." });
    }
  }

  if (state.kind === "done") {
    return <span className="text-[11px] text-emerald-300">{state.text} — ستظهر في الطابور.</span>;
  }

  return (
    <div className="mt-2 space-y-1">
      <p className="text-[11px] leading-6 text-brand-cream/70">
        الحلقة التالية: الموسم {episode.seasonNumber}، الحلقة {episode.episodeNumber} — سلسلة {episode.seriesTitle}
        {" · "}
        {episode.ageGroup}
      </p>
      <p className="text-[11px] leading-6 text-brand-cream/45">{episode.title}</p>
      <span className="inline-flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void createNext()}
          disabled={state.kind === "busy"}
          className="rounded-lg border border-brand-gold/25 px-2.5 py-1 text-[11px] text-brand-gold hover:bg-brand-gold/10 disabled:opacity-50"
        >
          {state.kind === "busy" ? "جارٍ الإرسال…" : "أنشئ الحلقة " + sequence}
        </button>
        {state.kind === "error" ? <span className="text-[11px] text-red-300">{state.text}</span> : null}
      </span>
    </div>
  );
}
