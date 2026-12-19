"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { buildKidsSeriesEpisode } from "@/features/videos/data/kids-story-factory";
import promoLibrary from "@/features/promos/data/promo-library.json";
import { RenderPromoButton } from "@/features/admin/video-library/render-promo-button";
import { HADY_SHOW, SEASON_ONE } from "@/features/videos/shows/hady-show";
import { buildStoryEpisodeDraft } from "@/features/videos/shows/story-to-episode";

type Candidate = {
  id: string; prophetId: string; prophetAr: string; beatSequence: number; title: string; summary: string;
  sourceReferences: string[]; sourceUrls: string[]; excludedDetails: string[];
};
type SourceOption = { id: string; category: string; title: string; text: string; sourceLabel: string; sourceUrl: string; audience?: string | null };
type Status = { loading: boolean; error: string; message: string };
const blankStatus: Status = { loading: false, error: "", message: "" };
const inputClass = "mt-2 w-full rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream";
const cardClass = "space-y-4 border-brand-gold/20 bg-black/10 p-5";

async function submitRequest(
  body: { title: string; description: string; category: "other"; narration: string; content: Record<string, unknown> },
  setStatus: (status: Status) => void,
) {
  setStatus({ loading: true, error: "", message: "" });
  try {
    const response = await fetch("/api/admin/videos/create", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (payload.error === "step_up_required" && typeof payload.nextPath === "string") {
      window.location.assign(payload.nextPath);
      return;
    }
    if (!response.ok) throw new Error(payload.error || "تعذر إنشاء طلب الفيديو.");
    setStatus({
      loading: false,
      error: "",
      message: payload.auditRecorded === true
        ? "تم تسجيل الطلب في سجل الإدارة وإرساله إلى طابور التوليد."
        : "تم إنشاء الطلب، لكن سجل التدقيق لم يؤكد التسجيل. راجع سجل الإدارة قبل إعادة المحاولة.",
    });
  } catch (error) {
    setStatus({ loading: false, error: error instanceof Error ? error.message : "حدث خطأ غير متوقع.", message: "" });
  }
}

function Result({ status }: { status: Status }) {
  return <div aria-live="polite" className="space-y-2">
    {status.error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-brand-cream/85">{status.error}</p>}
    {status.message && <p role="status" className="rounded-lg border border-brand-gold/20 bg-brand-gold/5 p-3 text-sm text-brand-cream">{status.message}</p>}
  </div>;
}

export function KidsGenerator() {
  const [sequence, setSequence] = useState("1");
  const [status, setStatus] = useState(blankStatus);
  const number = Number(sequence);
  const episode = useMemo(() => Number.isSafeInteger(number) && number > 0 && number <= 100000 ? buildKidsSeriesEpisode(number) : null, [number]);
  async function create() {
    if (!episode) return;
    await submitRequest({
      title: episode.title,
      description: episode.description,
      category: "other",
      narration: episode.text,
      content: {
        renderer: "template", workflow: "kids-series", audience: "kids", factorySequence: number,
        sourceId: episode.sourceId, seriesId: episode.seriesId, seriesTitle: episode.seriesTitle,
        seasonNumber: episode.seasonNumber, episodeNumber: episode.episodeNumber,
        learningObjective: episode.learningObjective, ageGroup: episode.ageGroup,
        visualTheme: episode.visualTheme, generationMode: episode.generationMode,
        contentFormat: "series_episode", videoFormat: "vertical", resolution: "1080x1920", language: "ar",
      },
    }, setStatus);
  }
  return <Card className={cardClass}>
    <div><h3 className="text-lg font-bold text-brand-gold">قصص مناسبة للأطفال — توليد تسلسلي</h3>
      <p className="mt-1 text-sm leading-6 text-brand-cream/60">النص باللهجة المصرية، بسيناريو وقيمة تربوية ومشهد مناسب للعمر. بعد اجتياز فحص المصدر والسلامة تظهر القصة في مكتبة الفيديوهات العامة، وتُعرض أيضًا داخل قسم الأطفال.</p></div>
    <label className="block text-sm text-brand-cream/70">رقم الحلقة
      <input type="number" min="1" max="100000" value={sequence} onChange={(event) => setSequence(event.target.value)} className={inputClass}/>
    </label>
    {episode && <div className="rounded-lg border border-brand-gold/15 bg-black/15 p-3">
      <p className="font-semibold text-brand-cream">{episode.title}</p>
      <p className="mt-1 text-xs text-brand-cream/50">{episode.seriesTitle} · الموسم {episode.seasonNumber} · الحلقة {episode.episodeNumber} · {episode.ageGroup}</p>
      <p className="mt-2 text-sm leading-7 text-brand-cream/75">{episode.text}</p>
      <p className="mt-2 text-xs text-brand-gold">الهدف التعليمي: {episode.learningObjective} · المشهد: {episode.visualTheme}</p>
    </div>}
    <Result status={status}/>
    <Button onClick={() => void create()} disabled={!episode || status.loading}>{status.loading ? "جارٍ إنشاء الطلب…" : "توليد حلقة الأطفال"}</Button>
  </Card>;
}

/**
 * «الحملات» — the promo panel, and the only way to start a promo from the studio.
 *
 * It used to build a request from one of fourteen concepts held in the app: a narration, a hook,
 * a feature path and a download CTA, posted to /api/admin/videos/create and rendered by the
 * template pipeline. Those concepts carried «حمّل تطبيق» and a store link, which the end-card rule
 * forbids, and they were a second way to make a promo next to the renderer that produced the ten
 * real films. The set is gone (19 Dec 2026).
 *
 * What is left is the renderer. The films it produces are in the promo library manifest, so this
 * panel reads that manifest and presses the same control the library cards carry: a slug goes to
 * /api/admin/videos/promo-render, the workflow dispatches, and the answer is a run link or the
 * failure's own words. No narration lives here, so nothing here can contradict the end card.
 */
const PROMO_FILMS = (
  (promoLibrary as unknown as { items?: Array<{ slug?: string; title_ar?: string }> }).items ?? []
).filter((item): item is { slug: string; title_ar: string } => typeof item.slug === "string" && item.slug.length > 0);

export function PromoGenerator() {
  const [slug, setSlug] = useState(PROMO_FILMS[0]?.slug ?? "");
  return <Card className={cardClass}>
    <div><h3 className="text-lg font-bold text-brand-gold">الحملات الترويجية لذِكر</h3>
      <p className="mt-1 text-sm leading-6 text-brand-cream/60">الأفلام العشرة يُنتجها مولّد المشروع نفسه (tools/promo-renderer): افتتاحية، ومشاهد من الموقع، وبطاقة نهاية تحمل العلامة والقسم والنطاق وحق التلاوة، ولا تحمل دعوة ولا رابط تنزيل. اختر الفيلم ثم ابدأ الرندر.</p></div>
    <label className="block text-sm text-brand-cream/70">الفيلم
      <select value={slug} onChange={(event) => setSlug(event.target.value)} disabled={!PROMO_FILMS.length} className={inputClass}>
        {PROMO_FILMS.map((entry) => <option key={entry.slug} value={entry.slug}>{entry.title_ar} — {entry.slug}</option>)}
      </select>
    </label>
    {!PROMO_FILMS.length && <p className="text-sm text-amber-200">لا يوجد فيلم في مكتبة الحملات.</p>}
    {slug ? <div className="on-dark rounded-lg border border-brand-gold/15 bg-black/15 p-3 text-sm leading-7 text-brand-cream/70">
      <p>لا نص مكتوب في هذه اللوحة: النص والبطاقة الأخيرة يعيشان في المولّد وحده، فلا يوجد نص ثانٍ يمكن أن يخالف القاعدة.</p>
      <p className="mt-2 text-xs leading-6 text-brand-cream/50">الرندر يجري في التشغيل الآلي لأنه يحتاج Pillow وffmpeg. يبدأ التشغيل في نحو دقيقة، ثم يظهر الملف الجديد في المكتبة بعد أن يصل تحديث المانيفست إلى النشر. <a href="/admin/video/library" className="text-brand-gold underline decoration-dotted">بطاقات الحملات في المكتبة</a></p>
    </div> : null}
    {slug ? <RenderPromoButton slug={slug} /> : null}
  </Card>;
}

export function ProphetGenerator() {
  const [items, setItems] = useState<Candidate[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [references, setReferences] = useState<string[]>([]);
  const [scriptReviewed, setScriptReviewed] = useState(false);
  const [detailsRemoved, setDetailsRemoved] = useState(false);
  const [childSafe, setChildSafe] = useState(false);
  const [visualsReviewed, setVisualsReviewed] = useState(false);
  const [status, setStatus] = useState(blankStatus);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/video-generation/prophet-candidates", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "تعذر تحميل مرشحات قصص الأنبياء.");
        setItems(Array.isArray(body.candidates) ? body.candidates : []);
      })
      .catch((error) => { if (!controller.signal.aborted) setStatus({ loading: false, error: error instanceof Error ? error.message : "تعذر تحميل المرشحات.", message: "" }); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => { setReferences([]); setScriptReviewed(false); setDetailsRemoved(false); setChildSafe(false); setVisualsReviewed(false); }, [selectedId]);
  const candidate = items.find((entry) => entry.id === selectedId);
  const checksComplete = Boolean(candidate) && candidate!.sourceReferences.length > 0 &&
    candidate!.sourceReferences.every((reference) => references.includes(reference)) &&
    scriptReviewed && detailsRemoved && childSafe && visualsReviewed;
  async function create() {
    if (!candidate) return;
    await submitRequest({
      title: candidate.title,
      description: "مشهد من سلسلة قصص الأنبياء بالصلصال — ملخص بحثي يحتاج اعتماد المصدر والمراجعة.",
      category: "other",
      narration: candidate.summary,
      content: {
        renderer: "template", workflow: "prophet-story", audience: "kids", prophetId: candidate.prophetId, beatSequence: candidate.beatSequence,
        verifiedReferences: references, scriptReviewed, unsupportedDetailsRemoved: detailsRemoved,
        childSafetyReviewed: childSafe, symbolicClayVisualsReviewed: visualsReviewed,
        videoFormat: "vertical", resolution: "1080x1920", language: "ar",
      },
    }, setStatus);
  }
  return <Card className={cardClass}>
    <div><h3 className="text-lg font-bold text-brand-gold">قصص الأنبياء بالصلصال — اعتماد بشري</h3>
      <p className="mt-1 text-sm leading-6 text-brand-cream/60">كل عنصر هنا مرشح بحث وليس حلقة معتمدة. لا يسمح النظام بالإنتاج حتى مراجعة المراجع والتفاصيل وسلامة الأطفال والرسومات الرمزية يدويًا.</p></div>
    <label className="block text-sm text-brand-cream/70">اختيار النبي والمشهد
      <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={loading || !items.length} className={inputClass}>
        <option value="">{loading ? "جارٍ تحميل المرشحات…" : "اختر مشهدًا"}</option>
        {items.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select>
    </label>
    {candidate && <div className="space-y-3 rounded-lg border border-brand-gold/15 bg-black/15 p-3">
      <p className="font-semibold text-brand-cream">{candidate.title}</p>
      <p className="text-sm leading-7 text-brand-cream/75">{candidate.summary}</p>
      {candidate.sourceReferences.map((reference, index) => <label key={reference} className="flex items-start gap-2 text-sm text-brand-cream/70">
        <input type="checkbox" checked={references.includes(reference)} onChange={(event) => setReferences((current) => event.target.checked ? [...new Set([...current, reference])] : current.filter((item) => item !== reference))}/>
        <span>{reference} — <a href={candidate.sourceUrls[index]} target="_blank" rel="noreferrer" className="text-brand-gold underline">فتح المرجع</a></span>
      </label>)}
      <div className="space-y-2 text-sm text-brand-cream/70">
        <label className="flex gap-2"><input type="checkbox" checked={scriptReviewed} onChange={(event) => setScriptReviewed(event.target.checked)}/> راجعت ملخص المشهد ومنعت أي أقوال غير مثبتة.</label>
        <label className="flex gap-2"><input type="checkbox" checked={detailsRemoved} onChange={(event) => setDetailsRemoved(event.target.checked)}/> استبعدت التفاصيل المختلف عليها أو غير المثبتة.</label>
        <label className="flex gap-2"><input type="checkbox" checked={childSafe} onChange={(event) => setChildSafe(event.target.checked)}/> راجعت ملاءمة وسلامة المحتوى للأطفال.</label>
        <label className="flex gap-2"><input type="checkbox" checked={visualsReviewed} onChange={(event) => setVisualsReviewed(event.target.checked)}/> راجعت رسومات رمزية بلا تجسيد لنبي أو صحابي أو ظل أو هيئة بشرية.</label>
      </div>
      {candidate.excludedDetails.length > 0 && <details className="text-xs text-brand-cream/55"><summary className="cursor-pointer text-brand-gold">التفاصيل المستبعدة</summary><ul className="mt-2 list-disc space-y-1 pr-5">{candidate.excludedDetails.map((item, i) => <li key={i}>{item}</li>)}</ul></details>}
    </div>}
    <Result status={status}/>
    <Button onClick={() => void create()} disabled={!checksComplete || status.loading}>{status.loading ? "جارٍ التحقق…" : "اعتماد المراجعة وبدء إنتاج المشهد"}</Button>
  </Card>;
}

const HADY_PARTS = [
  { id: "hook", title: "الافتتاحية — 24 إلى 48 كلمة" },
  { id: "advice", title: "النصيحة — 55 إلى 90 كلمة" },
  { id: "story", title: "القصة — 105 إلى 160 كلمة" },
  { id: "reflection", title: "التأمل — 34 إلى 62 كلمة" },
  { id: "closing", title: "الخاتمة — 18 إلى 38 كلمة" },
] as const;

export function HadyGenerator() {
  const [theme, setTheme] = useState<string>(SEASON_ONE[0]?.theme ?? "patience");
  const [sourceCategory, setSourceCategory] = useState<"quran" | "hadith" | "story">("quran");
  const [surahId, setSurahId] = useState("21");
  const [ayahNumber, setAyahNumber] = useState("83");
  const [sources, setSources] = useState<SourceOption[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [loadingSources, setLoadingSources] = useState(false);
  const [title, setTitle] = useState(SEASON_ONE[0]?.titleAr ?? HADY_SHOW.titleAr);
  const [parts, setParts] = useState<Record<string, string>>({ hook: "", advice: "", story: "", reflection: "", closing: "" });
  const [reviewed, setReviewed] = useState(false);
  const [status, setStatus] = useState(blankStatus);
  useEffect(() => {
    const controller = new AbortController();
    setLoadingSources(true); setSourceId(""); setSources([]);
    if (sourceCategory === "quran") {
      setLoadingSources(false);
      return () => controller.abort();
    }
    void fetch("/api/admin/video-generation/sources?category=" + sourceCategory, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "تعذر تحميل مصادر الحلقة.");
        setSources((Array.isArray(body.sources) ? body.sources as SourceOption[] : []).filter((entry) => entry.audience !== "kids"));
      })
      .catch((error) => { if (!controller.signal.aborted) setStatus({ loading: false, error: error instanceof Error ? error.message : "تعذر تحميل المصادر.", message: "" }); })
      .finally(() => { if (!controller.signal.aborted) setLoadingSources(false); });
    return () => controller.abort();
  }, [sourceCategory]);
  const selectedSource = sources.find((entry) => entry.id === sourceId);
  const storyDraft = selectedSource && sourceCategory === "story"
    ? buildStoryEpisodeDraft({
        title: selectedSource.title,
        text: selectedSource.text,
        sourceLabel: selectedSource.sourceLabel,
        sourceUrl: selectedSource.sourceUrl,
      })
    : null;
  const ready = reviewed && Boolean(selectedSource) && title.trim().length >= 3 && HADY_PARTS.every((part) => parts[part.id]?.trim());

  async function loadQuranSource() {
    const surah = Number(surahId);
    const ayah = Number(ayahNumber);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
      setStatus({ loading: false, error: "أدخل رقم سورة من 1 إلى 114 ورقم آية صحيحًا.", message: "" });
      return;
    }
    setLoadingSources(true);
    setStatus(blankStatus);
    try {
      const query = new URLSearchParams({ category: "quran", surahId: String(surah), ayahNumber: String(ayah) });
      const response = await fetch("/api/admin/video-generation/sources?" + query.toString(), { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.source) throw new Error(body.error || "تعذر تحميل الآية من المصحف المعتمد.");
      setSources([body.source as SourceOption]);
      setSourceId(String(body.source.id));
    } catch (error) {
      setStatus({ loading: false, error: error instanceof Error ? error.message : "تعذر تحميل الآية.", message: "" });
    } finally {
      setLoadingSources(false);
    }
  }
  async function create() {
    if (!selectedSource) return;
    const normalizedParts = { ...parts };
    if (!normalizedParts.hook.trim().startsWith(HADY_SHOW.signature.openingAr)) {
      normalizedParts.hook = HADY_SHOW.signature.openingAr + " " + normalizedParts.hook.trim();
    }
    if (!normalizedParts.closing.trim().endsWith(HADY_SHOW.signature.closingAr)) {
      normalizedParts.closing = normalizedParts.closing.trim() + " " + HADY_SHOW.signature.closingAr;
    }
    const narration = HADY_PARTS.map((part) => normalizedParts[part.id] ?? "").join("\n\n");
    await submitRequest({
      title, description: "حلقة من برنامج " + HADY_SHOW.titleAr + " — نص مصري ومصدر منشور موثق.",
      category: "other", narration,
      content: {
        renderer: "template", workflow: "hady-program", humanReviewed: reviewed,
        theme, week: SEASON_ONE.find((item) => item.theme === theme)?.week ?? 1,
        sourceCategory, sourceId, segments: HADY_PARTS.map((part) => ({ id: part.id, text: normalizedParts[part.id] ?? "" })),
        videoFormat: "vertical", resolution: "1080x1920", language: "ar",
      },
    }, setStatus);
  }
  return <Card className={cardClass}>
    <div><h3 className="text-lg font-bold text-brand-gold">{HADY_SHOW.titleAr} — إنتاج الحلقة</h3>
      <p className="mt-1 text-sm leading-6 text-brand-cream/60">برنامج مصري أسبوعي. اكتب الأجزاء الخمسة، واستخدم نصًا مصريًا ومصدرًا منشورًا. لن يبدأ الرندر إلا بعد المراجعة البشرية وفحص المصدر والمدة.</p></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="block text-sm text-brand-cream/70">موضوع الحلقة
        <select value={theme} onChange={(event) => { setTheme(event.target.value); const topic = SEASON_ONE.find((item) => item.theme === event.target.value); if (topic) setTitle(topic.titleAr); }} className={inputClass}>
          {SEASON_ONE.map((item) => <option key={item.theme} value={item.theme}>{item.titleAr}</option>)}
        </select>
      </label>
      <label className="block text-sm text-brand-cream/70">العنوان
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} className={inputClass}/>
      </label>
      <label className="block text-sm text-brand-cream/70">نوع المصدر
        <select value={sourceCategory} onChange={(event) => setSourceCategory(event.target.value as "quran" | "hadith" | "story")} className={inputClass}>
          <option value="quran">آية من المصحف المعتمد</option><option value="hadith">حديث منشور</option><option value="story">قصة أو سيرة منشورة</option>
        </select>
      </label>
      <label className="block text-sm text-brand-cream/70">المصدر
        {sourceCategory === "quran" ? <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2">
          <input aria-label="رقم السورة" type="number" min="1" max="114" value={surahId} onChange={(event) => setSurahId(event.target.value)} className={inputClass + " mt-0"} />
          <input aria-label="رقم الآية" type="number" min="1" max="286" value={ayahNumber} onChange={(event) => setAyahNumber(event.target.value)} className={inputClass + " mt-0"} />
          <Button type="button" variant="outline" onClick={() => void loadQuranSource()} disabled={loadingSources}>{loadingSources ? "..." : "تحميل الآية"}</Button>
        </div> : <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} disabled={loadingSources || !sources.length} className={inputClass}>
          <option value="">{loadingSources ? "جارٍ تحميل المصادر…" : "اختر مصدرًا منشورًا"}</option>
          {sources.map((entry) => <option key={entry.id} value={entry.id}>{entry.title} — {entry.sourceLabel}</option>)}
        </select>}
      </label>
    </div>
    {selectedSource && <div className="rounded-lg border border-brand-gold/15 bg-black/15 p-3 text-sm text-brand-cream/70">
      <p className="font-semibold text-brand-gold">{selectedSource.title}</p>
      <p className="mt-2 leading-7">{selectedSource.text}</p>
      <a href={selectedSource.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-brand-gold underline">فتح المصدر الأصلي</a>
      {storyDraft && <div className="mt-3 space-y-2 border-t border-brand-gold/15 pt-3">
        <Button type="button" variant="outline" onClick={() => {
          setParts((current) => ({ ...current, story: storyDraft.parts.story }));
          setTitle((current) => current.trim() ? current : storyDraft.title);
        }}>انقل القصة إلى جزء القصة</Button>
        <p className="text-xs leading-6 text-brand-cream/55">تُنقل القصة المنشورة حرفيًا داخل جزء القصة. الأجزاء الأخرى يكتبها كاتب البرنامج، والمراجعة البشرية شرط قبل الرندر.</p>
        {storyDraft.warnings.length > 0 && <ul className="list-disc space-y-1 ps-5 text-xs leading-6 text-amber-300/80">
          {storyDraft.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>}
      </div>}
    </div>}
    {HADY_PARTS.map((part) => <label key={part.id} className="block text-sm text-brand-cream/70">{part.title}
      <textarea rows={3} maxLength={2500} value={parts[part.id] ?? ""} onChange={(event) => setParts((current) => ({ ...current, [part.id]: event.target.value }))} className={inputClass + " leading-7"} placeholder="اكتب الجزء باللهجة المصرية. النصوص الدينية تُنقل حرفيًا من المصدر ولا يعاد تأليفها."/>
      <span className="mt-1 block text-xs text-brand-cream/45">{part.id === "hook" ? "تُضاف تحية هادي الثابتة تلقائيًا في البداية." : part.id === "closing" ? "تُضاف خاتمة هادي الثابتة تلقائيًا في النهاية." : "راجع عدد الكلمات وفق الحد الموضح أعلى الجزء."}</span>
    </label>)}
    <label className="flex items-start gap-2 text-sm text-brand-cream/70">
      <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)}/>
      راجعت النص كاملًا مع المصدر، وتأكدت من عدم وجود اقتباس ديني غير موثق أو فتوى.
    </label>
    <Result status={status}/>
    <Button onClick={() => void create()} disabled={!ready || status.loading}>{status.loading ? "جارٍ فحص الحلقة…" : "اعتماد وإنتاج حلقة هادي"}</Button>
  </Card>;
}

export default function AdvancedVideoGenerators() {
  return <section className="space-y-4" aria-label="مولدات الفيديو المتخصصة">
    <div><p className="text-xs uppercase tracking-[0.2em] text-brand-cream/40">SPECIAL VIDEO GENERATORS</p>
      <h2 className="text-xl font-bold text-brand-gold">مولدات الفيديو المتخصصة</h2>
      <p className="text-sm leading-6 text-brand-cream/55">مولد مستقل لكل مسار مع مصدره وصوته وقالب المشاهد المناسب له.</p></div>
    <div className="grid gap-4 xl:grid-cols-2"><KidsGenerator/><PromoGenerator/><ProphetGenerator/><HadyGenerator/></div>
  </section>;
}
