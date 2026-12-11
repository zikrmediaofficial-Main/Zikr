"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import LaylProgramPanel from "@/features/admin/video-studio/components/layl-program-panel";
import AdvancedVideoGenerators from "@/features/admin/video-studio/components/advanced-video-generators";
import {
  VIDEO_VOICE_PROFILES,
  getDefaultVideoVoiceProfile,
} from "@/features/videos/services/voice-profiles";
import { VIDEO_PUBLISH_SLOTS } from "@/features/social/services/video-publishing-schedule";

type Category = "quran" | "hadith" | "story" | "dua" | "adhkar" | "other";
type Format = "horizontal" | "vertical";
type HookStyle = "balanced" | "question" | "reflection" | "action";
type Source = {
  id: string;
  category: Category;
  title: string;
  text: string;
  sourceLabel: string;
  sourceUrl: string;
  grade?: string | null;
  audience?: string | null;
};
type ActiveTemplateOption = {
  versionId: string;
  title: string;
  version: number;
  audience: "general" | "kids";
  slug: string;
};

const CATEGORIES: Array<{ id: Category; title: string; description: string }> =
  [
    {
      id: "quran",
      title: "القرآن الكريم",
      description: "آية بالنص العثماني وتلاوتها من سجل المصحف.",
    },
    {
      id: "hadith",
      title: "الحديث الشريف",
      description: "حديث منشور مع مرجعه ودرجته المسجلة.",
    },
    {
      id: "dua",
      title: "الدعاء",
      description: "دعاء منشور بمصدره من مكتبة ذِكر.",
    },
    {
      id: "adhkar",
      title: "الأذكار",
      description: "ذكر مأثور من أحاديث منشورة ذات درجة مسجلة.",
    },
    {
      id: "story",
      title: "قصص موثقة",
      description: "ملخص قصير منشور وله مصادر مذكورة.",
    },
    {
      id: "other",
      title: "رسالة عامة",
      description: "نص توعوي غير منسوب إلى القرآن أو الحديث.",
    },
  ];

const IS_SOURCE_LOCKED = (category: Category) => category !== "other";
const AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
];
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const DAILY_SHORT_VIDEO_CAP = 4;
const PUBLISH_SLOTS = VIDEO_PUBLISH_SLOTS.map(
  (slot) => `${String(slot.hour).padStart(2, "0")}:${String(slot.minute).padStart(2, "0")}`,
);
const MIX_LABELS = [
  "القرآن 4/14",
  "الدعاء 4/14",
  "الحديث 2/14",
  "الأطفال 2/14",
  "الأذكار 1/14",
  "قصة موثقة 1/14",
];

export default function AdminVideoStudioClient() {
  const [category, setCategory] = useState<Category>("story");
  const [format, setFormat] = useState<Format>("vertical");
  const [hookStyle, setHookStyle] = useState<HookStyle>("balanced");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [narration, setNarration] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [activeTemplates, setActiveTemplates] = useState<
    ActiveTemplateOption[]
  >([]);
  const [templateVersionId, setTemplateVersionId] = useState("");
  const [voiceProfile, setVoiceProfile] = useState("documentary_male_msa");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [surahId, setSurahId] = useState("1");
  const [ayahNumber, setAyahNumber] = useState("1");
  const [sourceLoading, setSourceLoading] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState("");
  const [uploadedAudioAssetId, setUploadedAudioAssetId] = useState("");
  const [savedClips, setSavedClips] = useState<Array<{ id: string; title: string; category: string; audience: string; width: number; height: number; duration_seconds: number; status: string }>>([]);
  const [preferredClipId, setPreferredClipId] = useState("");
  useEffect(() => {
    let alive = true;
    fetch("/api/admin/video-clips", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : { clips: [] }))
      .then(data => { if (alive && Array.isArray(data.clips)) setSavedClips(data.clips.filter((clip: { status: string }) => clip.status === "approved")); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const [loading, setLoading] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isLocked = IS_SOURCE_LOCKED(category);
  const narrationLength = useMemo(() => narration.trim().length, [narration]);
  const [audienceChoice, setAudienceChoice] = useState<"general" | "kids">(
    "general"
  );
  const kidsAvailable = category === "story";
  const selectedAudience: "general" | "kids" =
    kidsAvailable && audienceChoice === "kids" ? "kids" : "general";
  const visibleSources = useMemo(
    () =>
      sources.filter(source =>
        selectedAudience === "kids"
          ? source.audience === "kids"
          : source.audience !== "kids"
      ),
    [sources, selectedAudience]
  );
  const visibleClips = useMemo(
    () => savedClips.filter(clip => clip.audience === selectedAudience),
    [savedClips, selectedAudience]
  );
  const compatibleTemplates = activeTemplates.filter(
    template => template.audience === selectedAudience
  );
  const voiceOptions = useMemo(
    () =>
      VIDEO_VOICE_PROFILES.filter(
        profile =>
          profile.mode === "tts" &&
          (selectedAudience === "kids"
            ? profile.style === "kids"
            : profile.style !== "kids")
      ),
    [selectedAudience]
  );

  useEffect(() => {
    if (
      sourceId &&
      category !== "quran" &&
      category !== "other" &&
      !sourcesLoading &&
      !visibleSources.some(source => source.id === sourceId)
    ) {
      setSourceId("");
      setNarration("");
    }
    if (preferredClipId && !visibleClips.some(clip => clip.id === preferredClipId)) {
      setPreferredClipId("");
    }
  }, [sourceId, preferredClipId, visibleSources, visibleClips, category, sourcesLoading]);

  useEffect(() => {
    if (
      templateVersionId &&
      !compatibleTemplates.some(
        template => template.versionId === templateVersionId
      )
    ) {
      setTemplateVersionId("");
    }
  }, [templateVersionId, compatibleTemplates]);

  useEffect(() => {
    const fallback = getDefaultVideoVoiceProfile(
      selectedAudience === "kids" ? "kids" : category
    );
    setVoiceProfile(
      fallback.mode === "tts" ? fallback.id : "documentary_male_msa"
    );
  }, [category, selectedAudience]);

  useEffect(() => {
    const controller = new AbortController();
    setTemplatesLoading(true);
    void fetch("/api/admin/video/templates", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(data.error || "تعذر تحميل القوالب النشطة.");
        const templates = Array.isArray(data.templates) ? data.templates : [];
        const versions = Array.isArray(data.versions) ? data.versions : [];
        const activeOptions: ActiveTemplateOption[] = versions
          .filter((version: { status?: string }) => version.status === "active")
          .flatMap(
            (version: {
              id?: string;
              template_id?: string;
              version?: number;
            }) => {
              const template = templates.find(
                (item: { id: string }) => item.id === version.template_id
              );
              return template && typeof version.id === "string"
                ? [
                    {
                      versionId: version.id,
                      title: template.title,
                      slug: template.slug,
                      audience: template.audience,
                      version: version.version,
                    },
                  ]
                : [];
            }
          );
        setActiveTemplates(activeOptions);
      })
      .catch(cause => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "تعذر تحميل القوالب النشطة."
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setTemplatesLoading(false);
      });
    return () => controller.abort();
  }, []);

  const selectSource = useCallback((source: Source) => {
    setSourceId(source.id);
    setTitle(source.title);
    setDescription(source.sourceLabel);
    setNarration(source.text);
    setError(null);
    setMessage(`تم تحميل نص المصدر: ${source.title}`);
  }, []);

  useEffect(() => {
    setSourceId("");
    setSources([]);
    setNarration("");
    setTitle("");
    setDescription("");
    setMessage(null);
    setError(null);
    if (category === "quran" || category === "other") return;

    const controller = new AbortController();
    setSourcesLoading(true);
    void fetch(`/api/admin/video-generation/sources?category=${category}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر تحميل المصادر.");
        setSources(Array.isArray(data.sources) ? data.sources : []);
      })
      .catch(cause => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : "تعذر تحميل المصادر."
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourcesLoading(false);
      });
    return () => controller.abort();
  }, [category]);

  async function loadQuranSource() {
    setError(null);
    setMessage(null);
    setSourceLoading(true);
    try {
      const query = new URLSearchParams({
        category: "quran",
        surahId,
        ayahNumber,
      });
      const response = await fetch(
        `/api/admin/video-generation/sources?${query}`,
        { cache: "no-store" }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر العثور على الآية.");
      selectSource(data.source as Source);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "تعذر تحميل الآية من المصدر."
      );
    } finally {
      setSourceLoading(false);
    }
  }

  function chooseAudio(file: File | null) {
    setError(null);
    setUploadedAudioUrl("");
    setUploadedAudioAssetId("");
    if (!file) {
      setAudioFile(null);
      return;
    }
    if (!AUDIO_TYPES.includes(file.type)) {
      setAudioFile(null);
      setError("اختر تسجيلًا بصيغة MP3 أو M4A أو WAV أو OGG أو WebM.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      setAudioFile(null);
      setError("حجم التسجيل يجب أن يكون أكبر من صفر وألا يتجاوز 15 ميغابايت.");
      return;
    }
    setAudioFile(file);
  }

  async function uploadHumanAudio(): Promise<string | null> {
    if (!audioFile) return "";
    if (uploadedAudioUrl && uploadedAudioAssetId) return uploadedAudioUrl;
    const response = await fetch(
      "/api/admin/video-generation/narration-upload",
      {
        method: "POST",
        headers: { "Content-Type": audioFile.type },
        body: audioFile,
      }
    );
    const payload = await response.json().catch(() => ({}));
    if (
      payload.error === "step_up_required" &&
      redirectToAdminStepUp(payload.nextPath)
    )
      return null;
    if (
      !response.ok ||
      typeof payload.audioUrl !== "string" ||
      typeof payload.mediaAssetId !== "string" ||
      payload.auditRecorded !== true
    ) {
      const requestedReference =
        typeof payload.requestedUploadReference === "string" &&
        payload.requestedUploadReference !== payload.uploadReference
          ? `؛ المرجع المطلوب: ${payload.requestedUploadReference}`
          : "";
      const recoveryReference =
        typeof payload.uploadReference === "string"
          ? ` (مرجع الاسترداد: ${payload.uploadReference}${requestedReference})`
          : "";
      throw new Error(
        `${payload.error || "تعذر تأكيد تسجيل رفع الصوت في سجل التدقيق؛ لم يتم إرفاقه بطلب الفيديو."}${recoveryReference}`
      );
    }
    if (payload.assetTrackingStatus !== "ready") {
      const requestedReference =
        typeof payload.requestedUploadReference === "string" &&
        payload.requestedUploadReference !== payload.uploadReference
          ? `؛ المرجع المطلوب: ${payload.requestedUploadReference}`
          : "";
      const recoveryReference =
        typeof payload.uploadReference === "string"
          ? ` (مرجع الاسترداد: ${payload.uploadReference}${requestedReference})`
          : "";
      setWarning(
        `تم رفع التسجيل، لكن حالة الأصل لم تصل إلى ready في مكتبة الوسائط؛ لن يتم إرفاقه بطلب الفيديو حتى اكتمال التسوية.${recoveryReference}`
      );
      return null;
    }
    setUploadedAudioUrl(payload.audioUrl);
    setUploadedAudioAssetId(payload.mediaAssetId);
    return payload.audioUrl as string;
  }

  async function createRequest() {
    setError(null);
    setMessage(null);
    setWarning(null);
    if (title.trim().length < 3) return setError("اكتب عنوانًا واضحًا للفيديو.");
    if (description.trim().length < 5)
      return setError("أضف وصفًا موجزًا للفيديو.");
    if (isLocked && !sourceId)
      return setError(
        category === "quran"
          ? "حمّل آية من المصحف أولًا."
          : "اختر نصًا منشورًا من قائمة المصادر أولًا."
      );
    if (!isLocked && narrationLength < 30)
      return setError("اكتب رسالة عامة لا تقل عن 30 حرفًا.");
    if (category === "quran" && audioFile)
      return setError("لا يمكن استبدال تلاوة الآية بتسجيل صوتي غير مرتبط بها.");

    setLoading(true);
    try {
      const uploadedAudioUrl = audioFile ? await uploadHumanAudio() : "";
      if (uploadedAudioUrl === null) return;
      const humanAudioUrl = uploadedAudioUrl;
      const response = await fetch("/api/admin/videos/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          sourceId: isLocked ? sourceId : undefined,
          narration: isLocked
            ? undefined
            : narration.trim().replace(/\s+/g, " "),
          humanAudioUrl: humanAudioUrl || undefined,
          humanAudioAssetId: humanAudioUrl ? uploadedAudioAssetId : undefined,
          content: {
            renderer: "template",
            workflow: "ai-video-studio",
            videoFormat: format,
            hookStyle,
            templateVersionId: templateVersionId || undefined,
            preferredClipId: preferredClipId || undefined,
            voiceProfile: category === "quran" ? "quran_reciter" : voiceProfile,
            language: "ar",
            resolution: format === "vertical" ? "1080x1920" : "1920x1080",
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (
        payload.error === "step_up_required" &&
        redirectToAdminStepUp(payload.nextPath)
      )
        return;
      if (!response.ok)
        throw new Error(payload.error || "تعذر إنشاء طلب الفيديو.");
      if (payload.auditRecorded === true) {
        setMessage(
          humanAudioUrl
            ? "تم حفظ الطلب بالتسجيل البشري الذي رفعته. سيفحص العامل صلاحية الصوت والفيديو قبل اعتماد الناتج."
            : category === "quran"
              ? "تم حفظ الطلب بنص الآية وتلاوتها من المصدر."
              : "تم حفظ الطلب. سيُستخدم صوت عربي إلكتروني طبيعي ما لم ترفع تسجيلًا بشريًا."
        );
      } else {
        setWarning(
          "تم حفظ طلب الفيديو بالفعل، لكن تعذر تأكيد تسجيله في سجل التدقيق. لا تعاود الإرسال؛ اطلب من مسؤول النظام مراجعة سجل الإدارة."
        );
      }
      setTitle("");
      setDescription("");
      setNarration("");
      setSourceId("");
      setAudioFile(null);
      setUploadedAudioUrl("");
      setUploadedAudioAssetId("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "تعذر الاتصال بالخادم. حاول مرة أخرى."
      );
    } finally {
      setLoading(false);
    }
  }

  async function createVerifiedBatch() {
    setError(null);
    setMessage(null);
    setWarning(null);
    setBatchLoading(true);
    const plans: Array<{
      category: Category;
      title: string;
      description: string;
      sourceId?: string;
      narration?: string;
    }> = [
      {
        category: "quran",
        title: "تدبر سورة الفاتحة: خريطة العبودية والهداية",
        description: "إنتاج تعليمي من نص المصحف ومصدر التفسير المرفق.",
        sourceId: "quran:1:1",
      },
    ];
    try {
      // Keep manual creation aligned with the worker: one small daily pack,
      // not a burst that can flood the generation and publishing queues.
      for (const category of ["dua", "hadith", "adhkar", "story"] as const) {
        if (plans.length >= DAILY_SHORT_VIDEO_CAP) break;
        const response = await fetch(
          `/api/admin/video-generation/sources?category=${category}`,
          { cache: "no-store" }
        );
        const data = await response.json().catch(() => ({}));
        const source = Array.isArray(data.sources)
          ? (data.sources[0] as Source | undefined)
          : undefined;
        if (source)
          plans.push({
            category,
            title: source.title,
            description: source.sourceLabel,
            sourceId: source.id,
          });
      }
      let created = 0;
      let failed = 0;
      let auditFailures = 0;
      for (const plan of plans) {
        const response = await fetch("/api/admin/videos/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: plan.title,
            description: plan.description,
            category: plan.category,
            sourceId: plan.sourceId,
            narration: plan.narration,
            content: {
              renderer: "template",
              workflow: "verified-batch",
              videoFormat: "vertical",
              language: "ar",
              resolution: "1080x1920",
              qualityPreset: "retention-first",
              hookSeconds: 3,
              captions: true,
              sourceCard: true,
              endCard: true,
            },
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (
          payload.error === "step_up_required" &&
          redirectToAdminStepUp(payload.nextPath)
        )
          return;
        if (response.ok) {
          created += 1;
          if (payload.auditRecorded !== true) auditFailures += 1;
        } else {
          failed += 1;
        }
      }
      if (auditFailures > 0) {
        setWarning(
          `تم إنشاء ${created} طلبًا، لكن ${auditFailures} عملية لم يؤكد سجل التدقيق تسجيلها. لا تعاود إنشاء الدفعة؛ اطلب مراجعة سجل الإدارة.`
        );
      } else if (failed > 0) {
        setWarning(
          `تم إنشاء ${created} طلبًا وتعذر إنشاء ${failed} طلبات أخرى. راجع الطابور قبل إعادة المحاولة.`
        );
      } else {
        setMessage(
          `تم إنشاء ${created} طلبًا موثقًا كحد أقصى لدفعة اليوم. لا تتجاوز الدفعات اليدوية الحصة اليومية البالغة ${DAILY_SHORT_VIDEO_CAP} فيديوهات.`
        );
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "تعذر إنشاء دفعة الفيديوهات."
      );
    } finally {
      setBatchLoading(false);
    }
  }

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-brand-cream/40">
            ZIKR VIDEO STUDIO
          </p>
          <h1 className="mt-2 text-3xl font-bold text-brand-gold md:text-4xl">
            استوديو إنتاج الفيديو
          </h1>
          <p className="mt-2 max-w-3xl leading-7 text-brand-cream/65">
            اختر مصدرًا منشورًا للنصوص الدينية؛ لا يكتب الذكاء الاصطناعي آية أو
            حديثًا من تلقاء نفسه. يمكن إرفاق تسجيل بشري حقيقي بدل الصوت
            الإلكتروني.
          </p>
          <div className="mt-4 grid gap-2 text-xs text-brand-cream/60 sm:grid-cols-3">
            <span className="rounded-xl border border-brand-gold/15 bg-brand-gold/5 px-3 py-2">
              افتتاحية قوية خلال 3 ثوانٍ
            </span>
            <span className="rounded-xl border border-brand-gold/15 bg-brand-gold/5 px-3 py-2">
              ترجمة ومرجع واضحان
            </span>
            <span className="rounded-xl border border-brand-gold/15 bg-brand-gold/5 px-3 py-2">
              نهاية عملية قابلة للتذكر
            </span>
          </div>
        </div>
        <Link
          href="/admin/video/requests"
          className="text-sm text-brand-gold underline-offset-4 hover:underline"
        >
          متابعة طابور الفيديوهات
        </Link>
      </header>

      <LaylProgramPanel />

      <AdvancedVideoGenerators />

      <Card className="border-brand-gold/20 bg-brand-gold/5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-brand-cream/40">
              14-DAY OPERATING PLAN
            </p>
            <h2 className="mt-1 text-xl font-bold text-brand-gold">
              خطة إنتاج ونشر مضبوطة
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-brand-cream/60">
              ثلاث فيديوهات قصيرة يوميًا فقط؛ الفيديو الرأسي المعتمد يعاد
              استخدامه على YouTube Shorts وFacebook Reels بدل توليد نسختين. لا
              ينشر الفيديو فور اكتمال الرندر، بل ينتظر أقرب موعد شاغر بتوقيت
              القاهرة.
            </p>
          </div>
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-100">
            <strong className="block text-emerald-200">
              الحصة اليومية: {DAILY_SHORT_VIDEO_CAP}/{DAILY_SHORT_VIDEO_CAP}
            </strong>
            <span className="text-xs text-emerald-100/70">
              دفعة الاستوديو لا تتجاوزها
            </span>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PUBLISH_SLOTS.map((slot, index) => (
            <div
              key={slot}
              className="rounded-xl border border-brand-gold/15 bg-black/20 px-3 py-3"
            >
              <span className="block text-xs text-brand-cream/45">
                الموعد {index + 1} — القاهرة
              </span>
              <strong className="mt-1 block text-lg text-brand-gold">
                {slot}
              </strong>
              <span className="text-xs text-brand-cream/50">
                YouTube Shorts + Facebook Reels
              </span>
            </div>
          ))}
        </div>
        <div
          className="mt-4 flex flex-wrap gap-2"
          aria-label="توزيع أنواع الفيديوهات على دورة 14 فيديو"
        >
          {MIX_LABELS.map(label => (
            <span
              key={label}
              className="rounded-full border border-brand-gold/15 px-3 py-1 text-xs text-brand-cream/65"
            >
              {label}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs leading-6 text-brand-cream/45">
          المنصات المفعلة حاليًا: YouTube وFacebook فقط. Instagram وTikTok غير
          مضافتين حتى تتوفر صلاحيات OAuth ومحولات نشر واختبارات خاصة بكل منصة.
          الموعد والحصة قابلان للمراجعة بعد 7 و14 يومًا من بيانات المشاهدة
          الفعلية.
        </p>
      </Card>

      <section
        aria-label="نوع المحتوى"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {CATEGORIES.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => setCategory(item.id)}
            aria-pressed={category === item.id}
            className={`rounded-2xl border p-4 text-right transition ${category === item.id ? "border-brand-gold/45 bg-brand-gold/10" : "border-brand-gold/10 bg-black/15 hover:border-brand-gold/25"}`}
          >
            <span className="font-bold text-brand-gold">{item.title}</span>
            <span className="mt-1 block text-sm leading-6 text-brand-cream/55">
              {item.description}
            </span>
          </button>
        ))}
      </section>

      <Card className="space-y-5 border-brand-gold/20 p-6">
        <div role="group" aria-label="جمهور الفيديو">
          <span className="mb-2 block text-sm text-brand-cream/70">
            جمهور الفيديو (أنت تختاره لكل فيديو)
          </span>
          <div className="flex gap-2">
            {(["general", "kids"] as const).map(option => {
              const disabled = option === "kids" && !kidsAvailable;
              return (
                <button
                  key={option}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selectedAudience === option}
                  onClick={() => setAudienceChoice(option)}
                  className={`rounded-full border px-5 py-2 text-sm transition disabled:opacity-40 ${selectedAudience === option ? "border-brand-gold/60 bg-brand-gold/15 text-brand-gold" : "border-brand-gold/15 text-brand-cream/70"}`}
                >
                  {option === "kids" ? "أطفال" : "عام"}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-xs leading-6 text-brand-cream/45">
            الاختيار يحدد المصادر والقوالب والمشاهد والصوت المتاحة. فيديوهات الأطفال تتاح من قسم القصص فقط وتمر بفحص الأطفال الآلي ولا تُعتمد يدويًا.
          </p>
        </div>
        <div>
          <label
            htmlFor="video-template-version"
            className="mb-2 block text-sm text-brand-cream/70"
          >
            نسخة القالب النشط
          </label>
          <select
            id="video-template-version"
            value={templateVersionId}
            onChange={event => setTemplateVersionId(event.target.value)}
            disabled={templatesLoading || compatibleTemplates.length === 0}
            className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream disabled:opacity-50"
          >
            <option value="">
              {templatesLoading
                ? "جارٍ تحميل القوالب النشطة…"
                : "اختيار تلقائي حسب المحتوى"}
            </option>
            {compatibleTemplates.map(template => (
              <option key={template.versionId} value={template.versionId}>
                {template.title} — v{template.version}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs leading-6 text-brand-cream/45">
            يمكن اختيار إصدار نشط ومعتمد فقط. الإصدار المختار يُثبّت داخل الطلب
            ولا يتغير إذا تم تفعيل نسخة أخرى لاحقًا.
          </p>
        </div>
        <div>
          <label htmlFor="video-saved-scene" className="mb-2 block text-sm text-brand-cream/70">
            مشهد محفوظ (اختياري)
          </label>
          <select
            id="video-saved-scene"
            value={preferredClipId}
            onChange={event => setPreferredClipId(event.target.value)}
            disabled={loading}
            className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream disabled:opacity-50"
          >
            <option value="">اختيار تلقائي متوازن</option>
            {visibleClips.map(clip => (
              <option key={clip.id} value={clip.id}>
                {clip.title} — {clip.width >= clip.height ? "أفقي" : "عمودي"} · {clip.duration_seconds}ث
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs leading-6 text-brand-cream/45">
            تظهر المشاهد المعتمدة فقط. يتحقق العامل من الحقوق والجمهور والاتجاه قبل الاستخدام، وإن لم يصلح المشهد يُسجَّل السبب ولا يُستبدل بمشهد آخر بصمت.
          </p>
        </div>
        {category !== "quran" ? (
          <div>
            <label
              htmlFor="video-voice-profile"
              className="mb-2 block text-sm text-brand-cream/70"
            >
              صوت الراوي
            </label>
            <select
              id="video-voice-profile"
              value={voiceProfile}
              onChange={event => setVoiceProfile(event.target.value)}
              disabled={loading || voiceOptions.length === 0}
              className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream disabled:opacity-50"
            >
              {voiceOptions.map(profile => (
                <option key={profile.id} value={profile.id}>
                  {profile.labelAr} — {profile.voice}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs leading-6 text-brand-cream/45">
              يُستخدم الصوت المختار للسرد فقط؛ نصوص القرآن والحديث والمصادر
              المقفلة لا يعاد تأليفها أو تغييرها.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-brand-gold/15 bg-black/15 p-4 text-sm leading-6 text-brand-cream/60">
            القرآن يستخدم التلاوة البشرية الموثقة المرتبطة بالآية، ولا يستخدم
            تحويل النص إلى كلام اصطناعي.
          </div>
        )}
        {category === "quran" ? (
          <div className="rounded-xl border border-brand-gold/15 bg-black/15 p-4">
            <p className="font-semibold text-brand-gold">
              تحديد آية من قاعدة المصحف
            </p>
            <p className="mt-1 text-sm leading-6 text-brand-cream/55">
              سيُحمّل النص العثماني والتلاوة المرتبطة به من مصدر المشروع؛ لا يمكن
              تعديل نص الآية يدويًا.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <label className="text-sm text-brand-cream/70">
                رقم السورة
                <Input
                  inputMode="numeric"
                  min={1}
                  max={114}
                  value={surahId}
                  onChange={event => setSurahId(event.target.value)}
                  className="mt-2"
                />
              </label>
              <label className="text-sm text-brand-cream/70">
                رقم الآية
                <Input
                  inputMode="numeric"
                  min={1}
                  value={ayahNumber}
                  onChange={event => setAyahNumber(event.target.value)}
                  className="mt-2"
                />
              </label>
              <Button
                variant="outline"
                className="self-end"
                onClick={() => void loadQuranSource()}
                disabled={sourceLoading}
              >
                {sourceLoading ? "جارٍ التحميل…" : "تحميل من المصحف"}
              </Button>
            </div>
          </div>
        ) : category !== "other" ? (
          <div>
            <label
              htmlFor="source-select"
              className="mb-2 block text-sm text-brand-cream/70"
            >
              اختر محتوى منشورًا ذا مصدر
            </label>
            <select
              id="source-select"
              value={sourceId}
              onChange={event => {
                const source = visibleSources.find(
                  item => item.id === event.target.value
                );
                if (source) selectSource(source);
                else {
                  setSourceId("");
                  setNarration("");
                }
              }}
              disabled={sourcesLoading || visibleSources.length === 0}
              className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream disabled:opacity-50"
            >
              <option value="">
                {sourcesLoading
                  ? "جارٍ تحميل المصادر المنشورة…"
                  : visibleSources.length
                    ? "اختر مصدرًا"
                    : "لا توجد مصادر منشورة مطابقة حاليًا"}
              </option>
              {visibleSources.map(source => (
                <option key={source.id} value={source.id}>
                  {source.title} — {source.sourceLabel}
                  {source.grade ? ` (${source.grade})` : ""}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-6 text-brand-cream/45">
              النص المعروض للقراءة فقط؛ لا تُقبل صياغة يدوية بديلة للنص المنسوب
              إلى مصدر ديني.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-sky-500/15 bg-sky-500/5 p-4 text-sm leading-7 text-sky-100/80">
            هذا المسار للرسائل العامة فقط، وليس لإضافة آيات أو أحاديث أو أذكار
            من دون مصدر. لا يضيف النظام اقتباسًا دينيًا من تلقاء نفسه.
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label
              className="mb-2 block text-sm text-brand-cream/70"
              htmlFor="video-title"
            >
              عنوان الفيديو
            </label>
            <Input
              id="video-title"
              value={title}
              onChange={event => setTitle(event.target.value)}
              maxLength={180}
              placeholder="عنوان واضح وجذاب من دون وعود مضللة"
            />
          </div>
          <div>
            <label
              className="mb-2 block text-sm text-brand-cream/70"
              htmlFor="video-description"
            >
              الوصف والمصدر
            </label>
            <Input
              id="video-description"
              value={description}
              onChange={event => setDescription(event.target.value)}
              maxLength={1000}
              placeholder="ملخص قصير أو مرجع المصدر"
            />
          </div>
          <div>
            <label
              className="mb-2 block text-sm text-brand-cream/70"
              htmlFor="video-format"
            >
              مقاس الفيديو
            </label>
            <select
              id="video-format"
              value={format}
              onChange={event => setFormat(event.target.value as Format)}
              className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream"
            >
              <option value="vertical">9:16 — مقاطع قصيرة / ريلز</option>
              <option value="horizontal">16:9 — يوتيوب</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-brand-gold/15 bg-black/10 p-4">
          <label
            htmlFor="video-hook-style"
            className="mb-2 block text-sm text-brand-cream/70"
          >
            أسلوب الافتتاحية — أول 3 ثوانٍ
          </label>
          <select
            id="video-hook-style"
            value={hookStyle}
            onChange={event => setHookStyle(event.target.value as HookStyle)}
            disabled={loading || batchLoading}
            className="w-full rounded-lg border border-brand-gold/20 bg-black/30 px-4 py-3 text-brand-cream"
          >
            <option value="balanced">
              متوازن — اختيار تلقائي حسب نوع المحتوى
            </option>
            <option value="question">سؤال يفتح فضول المشاهد</option>
            <option value="reflection">تأمل هادئ يناسب المحتوى الإيماني</option>
            <option value="action">خطوة عملية قابلة للتطبيق</option>
          </select>
          <p className="mt-2 text-xs leading-6 text-brand-cream/45">
            يغيّر هذا الاختيار الافتتاحية الظاهرة داخل الفيديو ونص المنشور
            المصاحب، مع بقاء النص الديني والمصدر دون تعديل.
          </p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <label
              className="block text-sm text-brand-cream/70"
              htmlFor="narration"
            >
              {isLocked
                ? "النص الأصلي من المصدر (للقراءة فقط)"
                : "نص الرسالة العامة"}
            </label>
            <span className="text-xs text-brand-cream/45">
              {narrationLength} حرفًا
            </span>
          </div>
          <textarea
            id="narration"
            value={narration}
            onChange={event => setNarration(event.target.value)}
            readOnly={isLocked}
            rows={8}
            maxLength={8000}
            className="w-full rounded-xl border border-brand-gold/20 bg-black/20 px-4 py-3 leading-8 text-brand-cream outline-none focus:border-brand-gold/50 read-only:opacity-90"
            placeholder={
              isLocked
                ? "اختر مصدرًا منشورًا ليظهر النص هنا…"
                : "اكتب رسالة عامة أصيلة؛ لا تنسبها إلى القرآن أو الحديث."
            }
          />
          {sourceId && isLocked && (
            <a
              href={
                visibleSources.find(source => source.id === sourceId)?.sourceUrl ||
                (category === "quran"
                  ? `https://quran.com/${surahId}/${ayahNumber}`
                  : "#")
              }
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs text-brand-gold hover:underline"
            >
              فتح مرجع المحتوى
            </a>
          )}
        </div>

        {category !== "quran" && (
          <div className="rounded-xl border border-brand-gold/15 bg-black/10 p-4">
            <label
              className="block text-sm font-semibold text-brand-cream/80"
              htmlFor="human-audio"
            >
              صوت بشري اختياري
            </label>
            <p className="mt-1 text-xs leading-6 text-brand-cream/50">
              ارفع تسجيلًا بشريًا حقيقيًا لقراءة النص أعلاه (MP3/M4A/WAV/OGG/WebM،
              حتى 15 MB). من دون تسجيل، سيستخدم العامل صوتًا عربيًا إلكترونيًا
              طبيعيًا — وليس صوت إنسان.
            </p>
            <input
              id="human-audio"
              type="file"
              accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/ogg,audio/webm"
              onChange={event => chooseAudio(event.target.files?.[0] ?? null)}
              className="mt-3 block w-full text-sm text-brand-cream file:ml-3 file:rounded-lg file:border file:border-brand-gold/20 file:bg-brand-gold/10 file:px-4 file:py-2 file:text-brand-gold"
            />
            {audioFile && (
              <p className="mt-2 text-xs text-emerald-200">
                التسجيل المختار: {audioFile.name}
                {uploadedAudioUrl ? " — تم رفعه" : ""}
              </p>
            )}
          </div>
        )}

        {warning && (
          <div
            role="status"
            className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-100"
          >
            {warning}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100"
          >
            {error}
          </div>
        )}
        {message && (
          <div
            role="status"
            className="rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100"
          >
            {message}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => void createRequest()}
            disabled={loading || sourceLoading || sourcesLoading}
          >
            {loading
              ? "جارٍ رفع التسجيل وإنشاء الطلب…"
              : "إرسال إلى طابور التوليد"}
          </Button>
          <Link
            href="/admin/social"
            className="inline-flex items-center justify-center rounded-lg border border-brand-gold/20 px-5 py-2 text-sm text-brand-gold hover:bg-brand-gold/10"
          >
            مركز النشر الاجتماعي
          </Link>
        </div>
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-bold text-emerald-200">
                دفعة اليوم المضبوطة — {DAILY_SHORT_VIDEO_CAP} فيديوهات كحد أقصى
              </h2>
              <p className="mt-1 text-sm leading-6 text-brand-cream/55">
                ينشئ فيديو قرآن واحدًا ومصدرين موثقين من الأنواع المتاحة، ثم يترك
                التوزيع والنشر المجدول للعامل. راجع الطابور قبل أي محاولة
                إضافية.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => void createVerifiedBatch()}
              disabled={batchLoading || loading}
            >
              {batchLoading ? "جارٍ إنشاء الدفعة…" : "إنشاء دفعة موثقة"}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="border-brand-gold/10 bg-black/10 p-5">
        <h2 className="text-lg font-bold text-brand-gold">ضمانات المسار</h2>
        <ul className="mt-2 list-disc space-y-1 pr-5 text-sm leading-7 text-brand-cream/55">
          <li>
            مصادر القرآن والحديث والدعاء والقصص تُعاد قراءتها من قاعدة البيانات
            عند الطلب وعند الرندر؛ أي اختلاف في النص يوقف الفيديو.
          </li>
          <li>
            يُفحص ملف الفيديو للتأكد من وجود صورة وصوت، ودقة الأبعاد، وترميز MP4،
            ومستوى صوت غير صامت قبل تسجيل النجاح.
          </li>
          <li>
            التسجيل الذي ترفعه يُستخدم كما هو بعد فحصه تقنيًا؛ جودة الإلقاء
            ومطابقة الصوت للنص تحتاج مراجعة بشرية قبل النشر.
          </li>
          <li>
            لا يمكن ضمان عدد المشاهدات أو الانتشار؛ تُستخدم أبعاد Shorts/Reels
            ولقطات نصية متحركة، وتظل مراجعة العنوان والصورة المصغرة والنشر
            ضرورية.
          </li>
        </ul>
      </Card>
    </Container>
  );
}
