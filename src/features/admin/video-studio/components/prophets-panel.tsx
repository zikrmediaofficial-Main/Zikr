"use client";

/**
 * قصص الأنبياء — the plain series, not the clay one.
 *
 * The clay panel produces scenes from symbolic claymation guidance. This one
 * produces the same stories told plainly, over the story pipeline, from the same
 * research beats: each beat is a short Arabic summary with its own Quran
 * references, so a video made here is not a written biography but a cited beat.
 *
 * The content is the reason this panel exists rather than a second engine. The
 * research file carries 25 prophets and 156 beats, median 120 characters, each
 * with at least one reference; nothing here writes new text. What it will not do
 * is generate from a beat whose references the operator has not opened, because
 * the series rule is that automated checks are not religious approval.
 */

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PROPHET_STORY_RESEARCH_CANDIDATES } from "@/features/videos/data/prophet-story-series";

type Status = { loading: boolean; error: string; message: string };
const blankStatus: Status = { loading: false, error: "", message: "" };

const inputClass = "mt-2 w-full rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream";
const cardClass = "space-y-4 border-brand-gold/20 bg-black/10 p-5";

export default function ProphetsPanel() {
  const [prophetId, setProphetId] = useState(PROPHET_STORY_RESEARCH_CANDIDATES[0]?.id ?? "");
  const [beatSequence, setBeatSequence] = useState(1);
  const [referencesOpened, setReferencesOpened] = useState<string[]>([]);
  const [noInvention, setNoInvention] = useState(false);
  const [noDepiction, setNoDepiction] = useState(false);
  const [status, setStatus] = useState<Status>(blankStatus);

  const prophet = useMemo(
    () => PROPHET_STORY_RESEARCH_CANDIDATES.find((entry) => entry.id === prophetId) ?? null,
    [prophetId],
  );
  const beat = useMemo(
    () => prophet?.storyBeats.find((entry) => entry.sequence === beatSequence) ?? null,
    [prophet, beatSequence],
  );
  const beatReferences = beat?.references ?? [];
  const referencesComplete =
    beatReferences.length > 0 && beatReferences.every((reference) => referencesOpened.includes(reference));
  const ready = Boolean(prophet && beat) && referencesComplete && noInvention && noDepiction;

  function selectProphet(id: string) {
    setProphetId(id);
    setBeatSequence(1);
    setReferencesOpened([]);
    setNoInvention(false);
    setNoDepiction(false);
    setStatus(blankStatus);
  }

  async function create() {
    if (!prophet || !beat) return;
    // A refusal, not a message: a beat with no reference is not a story we are
    // allowed to tell, whatever the data looks like today. The button is disabled
    // in that state, and this catches the state arriving another way.
    if (beat.references.length === 0) {
      setStatus({
        loading: false,
        error: "هذا المقطع بلا مرجع قرآني، ولا يُنتج منه فيديو حتى يُوثَّق.",
        message: "",
      });
      return;
    }
    setStatus({ loading: true, error: "", message: "" });
    try {
      const response = await fetch("/api/admin/videos/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${prophet.prophetAr} — ${beat.summaryAr.slice(0, 60)}`,
          description: "حلقة من سلسلة قصص الأنبياء — ملخص موثّق من القرآن بمراجعة بشرية للمراجع.",
          category: "story",
          narration: beat.summaryAr,
          content: {
            renderer: "template",
            workflow: "prophet-story",
            seriesId: "prophets",
            seriesTitle: "قصص الأنبياء",
            audience: "general",
            prophetId: prophet.id,
            beatSequence: beat.sequence,
            sourceId: `prophet:${prophet.id}:${beat.sequence}`,
            sourceLabel: `${prophet.prophetAr} — ${beat.references.join(" · ")}`,
            sourceUrl: prophet.sourceUrls[0],
            verifiedReferences: referencesOpened,
            scriptReviewed: noInvention,
            unsupportedDetailsRemoved: noInvention,
            symbolicClayVisualsReviewed: false,
            prophetVisualRules: true,
            videoFormat: "vertical",
            resolution: "1080x1920",
            language: "ar",
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && typeof payload.nextPath === "string") {
        window.location.assign(payload.nextPath);
        return;
      }
      if (!response.ok) throw new Error(payload.error || "تعذر إنشاء طلب الفيديو.");
      setStatus({ loading: false, error: "", message: "تم إنشاء الحلقة وإرسالها إلى طابور التوليد." });
    } catch (error) {
      setStatus({
        loading: false,
        error: error instanceof Error ? error.message : "حدث خطأ غير متوقع.",
        message: "",
      });
    }
  }

  return (
    <Card className={cardClass}>
      <div>
        <h3 className="text-lg font-bold text-brand-gold">قصص الأنبياء</h3>
        <p className="mt-1 text-sm leading-6 text-brand-cream/60">
          الحلقة هنا مقطع واحد من سيرة نبي، مأخوذ من ملخص بحثي له مرجع قرآني، وبلا تجسيد. لا يسمح
          النظام بالإنتاج حتى تفتح مراجع المقطع وتقرّ بأنك لم تضف شيئًا من خارجها.
        </p>
      </div>

      <label className="block text-sm text-brand-cream/70">
        النبي
        <select value={prophetId} onChange={(event) => selectProphet(event.target.value)} className={inputClass}>
          {PROPHET_STORY_RESEARCH_CANDIDATES.map((entry) => (
            <option key={entry.id} value={entry.id}>{entry.prophetAr}</option>
          ))}
        </select>
      </label>

      {prophet && (
        <label className="block text-sm text-brand-cream/70">
          المقطع ({prophet.storyBeats.length} في هذه السيرة)
          <select
            value={beatSequence}
            onChange={(event) => { setBeatSequence(Number(event.target.value)); setReferencesOpened([]); setStatus(blankStatus); }}
            className={inputClass}
          >
            {prophet.storyBeats.map((entry) => (
              <option key={entry.sequence} value={entry.sequence}>
                {entry.sequence}. {entry.summaryAr.slice(0, 70)}
              </option>
            ))}
          </select>
        </label>
      )}

      {prophet && beat && (
        <div className="space-y-3 rounded-lg border border-brand-gold/15 bg-black/15 p-3">
          <p className="text-sm leading-7 text-brand-cream/85">{beat.summaryAr}</p>
          <div className="space-y-2">
            {beat.references.map((reference) => {
              const source = prophet.quranReferences.find((entry) => entry.reference === reference);
              return (
                <label key={reference} className="flex items-start gap-2 text-sm text-brand-cream/70">
                  <input
                    type="checkbox"
                    checked={referencesOpened.includes(reference)}
                    onChange={(event) =>
                      setReferencesOpened((current) =>
                        event.target.checked ? [...new Set([...current, reference])] : current.filter((item) => item !== reference),
                      )
                    }
                  />
                  <span>
                    {reference}
                    {source?.supportedFact ? ` — ${source.supportedFact}` : ""}
                    {source?.url ? (
                      <a href={source.url} target="_blank" rel="noreferrer" className="mr-2 text-brand-gold underline">
                        فتح المرجع
                      </a>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="space-y-2 text-sm text-brand-cream/70">
            <label className="flex gap-2">
              <input type="checkbox" checked={noInvention} onChange={(event) => setNoInvention(event.target.checked)} />
              لم أضف تفاصيل أو حوارًا أو معجزات خارج هذه المراجع.
            </label>
            <label className="flex gap-2">
              <input type="checkbox" checked={noDepiction} onChange={(event) => setNoDepiction(event.target.checked)} />
              لن يُجسَّد النبي أو الصحابة بأي شكل، لا وجه ولا جسد ولا ظل.
            </label>
          </div>
          {prophet.unverifiedOrDisputed.length > 0 && (
            <details className="text-xs text-brand-cream/55">
              <summary className="cursor-pointer text-brand-gold">تفاصيل مستبعدة ({prophet.unverifiedOrDisputed.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pr-5">
                {prophet.unverifiedOrDisputed.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}

      <div aria-live="polite" className="space-y-2">
        {status.error && (
          <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-brand-cream/85">{status.error}</p>
        )}
        {status.message && (
          <p role="status" className="rounded-lg border border-brand-gold/20 bg-brand-gold/5 p-3 text-sm text-brand-cream">{status.message}</p>
        )}
      </div>

      <Button onClick={() => void create()} disabled={!ready || status.loading}>
        {status.loading ? "جارٍ الإنشاء…" : "إنتاج حلقة قصص الأنبياء"}
      </Button>
    </Card>
  );
}
