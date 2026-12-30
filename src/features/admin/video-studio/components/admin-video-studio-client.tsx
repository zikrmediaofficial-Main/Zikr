"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import QuranSituationMatcher from "./quran-situation-matcher";
import QuranVersePicker, {
  type QuranVerseSelection,
} from "@/features/admin/video-studio/components/quran-verse-picker";
import SavedVideosPanel, {
  type SavedVideoRow,
} from "@/features/admin/video-studio/components/saved-videos-panel";
import LookSettingsPanel from "@/features/admin/video-studio/components/look-settings-panel";
import {
  videoCompositionKey,
  type VideoCompositionOverrides,
  type VideoCompositionTuning,
} from "@/features/videos/services/video-composition";
import {
  VIDEO_VOICE_PROFILES,
  getDefaultVideoVoiceProfile,
} from "@/features/videos/services/voice-profiles";
import { videoHookChoices } from "@/features/videos/services/video-creative-variation";
import { MAX_AUTO_VIDEO_SECONDS } from "@/features/videos/services/render-duration";
import { MAX_VIDEO_DAILY_TARGET } from "@/features/videos/config/daily-target";
import {
  videoAudioVoiceAllowedForCategory,
  type VideoAudioDefaultCategory,
} from "@/features/videos/services/video-audio-defaults";
import { QURAN_VIDEO_RECITERS } from "@/features/videos/services/quran-reciter";
import { manualQuranFilmNotice, manualQuranFilmRefusal } from "@/features/videos/services/quran-manual-film-policy";
import { VIDEO_AUTOMATION_PROGRAMS } from "@/features/videos/services/video-automation-defaults";
import { VIDEO_PUBLISH_SLOTS } from "@/features/social/services/video-publishing-schedule";
import {
  quranAyahLabel,
  recommendedPick,
  type QuranCollection,
  type QuranCollectionPick,
} from "@/features/videos/data/curated-quran-collections";
import {
  deriveRequestText,
  type QuranCollectionMatch,
} from "@/features/videos/data/quran-collection-match";
import { targetExceedsCap } from "@/features/videos/services/video-daily-cap";
import type { VideoDailyCap } from "@/features/videos/services/video-daily-cap";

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
type SavedClip = {
  id: string;
  title: string;
  category: string;
  audience: string;
  width: number;
  height: number;
  duration_seconds: number;
  status: string;
};
type StepId = "type" | "story" | "look" | "voice" | "scene" | "send";

/**
 * The studio is one job in six steps instead of one long form. The order is the
 * order an operator actually decides in: what kind of video, what it says, how
 * it looks, who reads it, which approved footage, then send.
 */
const STEPS: Array<{ id: StepId; title: string; hint: string }> = [
  { id: "type", title: "نوع الفيديو", hint: "قرآن، حديث، دعاء، أذكار، قصة، أو رسالة" },
  { id: "story", title: "السيناريو والموضوع", hint: "الآية أو النص المنشور، والعنوان" },
  { id: "look", title: "القالب والمقاس", hint: "القالب النشط والجمهور والافتتاحية" },
  { id: "voice", title: "الصوت", hint: "الراوي الإلكتروني أو تسجيلك البشري" },
  { id: "scene", title: "المشهد المحفوظ", hint: "لقطة معتمدة أو اختيار تلقائي" },
  { id: "send", title: "المراجعة والإرسال", hint: "ملخص الاختيارات ثم الإرسال" },
];

const CATEGORIES: Array<{
  id: Category;
  title: string;
  description: string;
  badge: string;
  /** Set when the manual path cannot make this kind of film at all; the card stays and explains. */
  unavailable?: string;
}> = [
  {
    id: "quran",
    title: "فيديو قرآن",
    description: "آية بالنص العثماني وتلاوتها من سجل المصحف.",
    badge: "تلاوة موثقة",
    // Open again, and for a reason rather than by request: fourteen chapters now carry measured ayah
    // boundaries, so a verse inside one of them is cut out of the recording at the measured edge instead of
    // being replaced by the whole chapter. A verse we cannot cut is refused beside the picker with the
    // sentence the API returns.
  },
  {
    id: "hadith",
    title: "حديث شريف",
    description: "حديث منشور مع مرجعه ودرجته المسجلة.",
    badge: "مصدر مقيّد",
  },
  {
    id: "dua",
    title: "دعاء",
    description: "دعاء منشور بمصدره من مكتبة ذِكر.",
    badge: "مصدر مقيّد",
  },
  {
    id: "adhkar",
    title: "أذكار",
    description: "ذكر مأثور من أحاديث منشورة ذات درجة مسجلة.",
    badge: "مصدر مقيّد",
  },
  {
    id: "story",
    title: "قصة موثقة",
    description: "ملخص قصير منشور وله مصادر مذكورة.",
    badge: "مصدر مقيّد",
  },
  {
    id: "other",
    title: "رسالة عامة",
    description: "نص توعوي غير منسوب إلى القرآن أو الحديث.",
    badge: "كتابة حرة",
  },
];

/**
 * Type marks are drawn, not typed: the ornamental Arabic glyphs that read as an
 * icon in one font land as an empty box in another, so the six types get six
 * paths that render the same everywhere.
 */
function TypeGlyph({ id }: { id: Category }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (id === "quran") {
    return (
      <svg {...common}>
        <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H5.5A1.5 1.5 0 0 1 4 15.5z" />
        <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H14a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h4.5A1.5 1.5 0 0 0 20 15.5z" />
      </svg>
    );
  }
  if (id === "hadith") {
    return (
      <svg {...common}>
        <path d="M6 3.5h9.5L19 7v13.5H6z" />
        <path d="M15 3.5V7h4" />
        <path d="M9 11h7M9 14.5h7M9 18h4" />
      </svg>
    );
  }
  if (id === "dua") {
    return (
      <svg {...common}>
        <path d="M8 3.5c-1.6 2.4-2.4 4.6-2.4 6.8 0 2.2.9 3.6 2.4 3.6s2.4-1.4 2.4-3.6c0-2.2-.8-4.4-2.4-6.8z" />
        <path d="M16 3.5c1.6 2.4 2.4 4.6 2.4 6.8 0 2.2-.9 3.6-2.4 3.6s-2.4-1.4-2.4-3.6c0-2.2.8-4.4 2.4-6.8z" />
        <path d="M5 17.5c2 2 4.5 3 7 3s5-1 7-3" />
      </svg>
    );
  }
  if (id === "adhkar") {
    return (
      <svg {...common}>
        <circle cx="12" cy="5" r="1.6" />
        <circle cx="17.5" cy="8.2" r="1.6" />
        <circle cx="17.5" cy="14.2" r="1.6" />
        <circle cx="12" cy="17.4" r="1.6" />
        <circle cx="6.5" cy="14.2" r="1.6" />
        <circle cx="6.5" cy="8.2" r="1.6" />
      </svg>
    );
  }
  if (id === "story") {
    return (
      <svg {...common}>
        <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
        <path d="M17 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M15.5 4.5l4 4L8 20H4v-4z" />
      <path d="M13 7l4 4" />
    </svg>
  );
}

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
// The cap is the shared daily target, not a studio-local number: the studio, the
// runner and the worker must agree or the queue and the button disagree.
const DAILY_SHORT_VIDEO_CAP = MAX_VIDEO_DAILY_TARGET;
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

/**
 * The studio carries its own surface tokens so the same markup reads correctly
 * on the deep-green admin shell and on the paper surface. The admin panel has no
 * theme switch of its own; this is what lets the page be measured on both.
 */
const STUDIO_TOKENS: Record<"dark" | "light", CSSProperties> = {
  dark: {
    "--s-ink": "#f6f0e5",
    "--s-ink-soft": "rgba(246,240,229,0.74)",
    "--s-ink-faint": "rgba(246,240,229,0.58)",
    "--s-panel": "rgba(7,46,42,0.55)",
    "--s-panel-sunk": "rgba(0,0,0,0.24)",
    "--s-line": "rgba(199,168,107,0.20)",
    "--s-line-strong": "rgba(199,168,107,0.38)",
    "--s-accent": "#c7a86b",
    "--s-accent-strong": "#e6d7b3",
    "--s-accent-soft": "rgba(199,168,107,0.14)",
    "--s-accent-ink": "#072e2a",
    "--s-ground": "#072e2a",
    "--s-good": "#6ee7b7",
    "--s-good-bg": "rgba(16,185,129,0.14)",
    "--s-warn": "#fcd34d",
    "--s-warn-bg": "rgba(251,191,36,0.14)",
    "--s-bad": "#fca5a5",
    "--s-bad-bg": "rgba(239,68,68,0.16)",
  } as CSSProperties,
  light: {
    "--s-ink": "#12211c",
    "--s-ink-soft": "#4c5b54",
    "--s-ink-faint": "#5f6d65",
    "--s-panel": "#ffffff",
    "--s-panel-sunk": "#f3ecdd",
    "--s-line": "rgba(14,75,69,0.14)",
    "--s-line-strong": "rgba(14,75,69,0.26)",
    "--s-accent": "#a8813a",
    "--s-accent-strong": "#74551a",
    "--s-accent-soft": "rgba(199,168,107,0.18)",
    // White on this gold measures 3.58:1 on the small badges; near-black measures 5.16:1.
    "--s-accent-ink": "#1b1206",
    "--s-ground": "#f3ecdd",
    "--s-good": "#0f6b4f",
    "--s-good-bg": "rgba(16,185,129,0.12)",
    "--s-warn": "#7a4b06",
    "--s-warn-bg": "rgba(251,191,36,0.18)",
    "--s-bad": "#9b1c1c",
    "--s-bad-bg": "rgba(239,68,68,0.10)",
  } as CSSProperties,
};

export default function AdminVideoStudioClient({
  theme = "dark",
  publishSlots = null,
  dailyTarget = null,
  dailyCap,
}: {
  /** The admin shell is deep green, so the studio opens dark there. */
  theme?: "dark" | "light";
  /**
   * The publish times as the schedule actually runs them, or null when the schedule could not be read.
   * This used to be VIDEO_PUBLISH_SLOTS - the seed constant, whose own doc comment says nothing that
   * decides a publish time may read it. The summary printed it under «أربعة مواعيد ثابتة يوميًا», so
   * the studio showed a constant while the control centre showed the table: two numbers, one schedule.
   */
  publishSlots?: string[] | null;
  /**
   * video_automation_daily_target - the number the factory reads. The constant below is only the
   * ceiling; this box used to print «50/50», the ceiling twice, as though it were the quota. Two
   * numbers for one idea on the same screen, and the one a person could change was not shown at all.
   */
  dailyTarget?: number | null;
  /**
   * How many films a Cairo day can actually hold, and the sentence that says where that number
   * comes from. The target above is a number a person sets; this is the number the factory can
   * reach. On 22 December the setting read 20 while the schedules could express 4, and the box
   * printed the 20 alone - so a reader saw three films against a promise of twenty.
   */
  dailyCap?: VideoDailyCap;
}) {
  const [step, setStep] = useState<StepId>("type");
  const [category, setCategory] = useState<Category>("quran");
  const [format, setFormat] = useState<Format>("vertical");
  const [hookStyle, setHookStyle] = useState<HookStyle>("balanced");
  const [hookLine, setHookLine] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [narration, setNarration] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [activeTemplates, setActiveTemplates] = useState<ActiveTemplateOption[]>([]);
  const [templateVersionId, setTemplateVersionId] = useState("");
  const [voiceProfile, setVoiceProfile] = useState("documentary_male_msa");
  const [audioDefaults, setAudioDefaults] = useState<{
    categories: Partial<Record<string, { voiceProfile: string }>>;
    quranReciter: string;
  } | null>(null);
  const [audioDefaultsBusy, setAudioDefaultsBusy] = useState(false);
  const [publishPrivacy, setPublishPrivacy] = useState("public");
  const [publishSaved, setPublishSaved] = useState<string | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [automation, setAutomation] = useState<{
    program: string;
    promoWeeklyTarget: number;
    promoTimeZone: string;
    socialPublishAfter: string;
  }>({ program: "all-types", promoWeeklyTarget: 2, promoTimeZone: "Africa/Cairo", socialPublishAfter: "" });
  const [automationBusy, setAutomationBusy] = useState(false);
  const [automationMessage, setAutomationMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [publishMessage, setPublishMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [audioDefaultsMessage, setAudioDefaultsMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [quranSelection, setQuranSelection] = useState<QuranVerseSelection | null>(null);
  const [quranLoadingRef, setQuranLoadingRef] = useState<string | null>(null);
  const [manualSurahId, setManualSurahId] = useState("1");
  const [manualAyahNumber, setManualAyahNumber] = useState("1");
  const [manualOpen, setManualOpen] = useState(false);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState("");
  const [uploadedAudioAssetId, setUploadedAudioAssetId] = useState("");
  const [savedClips, setSavedClips] = useState<SavedClip[]>([]);
  const [preferredClipId, setPreferredClipId] = useState("");
  const [loading, setLoading] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [libraryRefresh, setLibraryRefresh] = useState(0);
  const [lookEnabled, setLookEnabled] = useState(false);
  const [lookTuning, setLookTuning] = useState<VideoCompositionTuning>({});
  const [lookDefaults, setLookDefaults] = useState<VideoCompositionOverrides | null>(null);
  const stepRef = useRef<HTMLDivElement | null>(null);
  const reuseGuard = useRef(false);
  const pendingSourceId = useRef<string | null>(null);
  const narrationRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/video/look-defaults", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : { defaults: null }))
      .then(data => {
        if (alive && data && typeof data === "object") {
          setLookDefaults((data as { defaults?: VideoCompositionOverrides | null }).defaults ?? null);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    // Ask for the approved shelf, ordered the way the worker chooses, instead of filtering the
    // newest hundred rows in the browser: the filter used to run on a window the generated scenes
    // filled, so approved clips fell out of the answer without anything saying so.
    fetch("/api/admin/video-clips?status=approved&order=least-used", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : { clips: [] }))
      .then(data => {
        if (alive && Array.isArray(data.clips))
          setSavedClips(
            data.clips.filter((clip: { status: string }) => clip.status === "approved")
          );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const isLocked = IS_SOURCE_LOCKED(category);
  const narrationLength = useMemo(() => narration.trim().length, [narration]);
  const [audienceChoice, setAudienceChoice] = useState<"general" | "kids">("general");
  const kidsAvailable = category === "story";
  const selectedAudience: "general" | "kids" =
    kidsAvailable && audienceChoice === "kids" ? "kids" : "general";
  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/video/audio-defaults", { cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then(payload => {
        if (cancelled || !payload) return;
        setAudioDefaults(
          payload.defaults ?? { categories: {}, quranReciter: "rotate" },
        );
      })
      .catch(() => undefined);
    fetch("/api/admin/video/automation-defaults", { cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then(payload => {
        if (cancelled || !payload?.defaults) return;
        setAutomation({
          program: payload.defaults.program ?? "all-types",
          promoWeeklyTarget: payload.defaults.promoWeeklyTarget ?? 2,
          promoTimeZone: payload.defaults.promoTimeZone ?? "Africa/Cairo",
          socialPublishAfter: payload.defaults.socialPublishAfter ?? "",
        });
      })
      .catch(() => undefined);
    fetch("/api/admin/video/publish-defaults", { cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then(payload => {
        if (cancelled || !payload) return;
        const saved = payload.defaults?.uploadPrivacy;
        if (typeof saved === "string") {
          setPublishSaved(saved);
          setPublishPrivacy(saved);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveAutomationDefaults() {
    setAutomationBusy(true);
    setAutomationMessage(null);
    try {
      const response = await fetch("/api/admin/video/automation-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          program: automation.program,
          promoWeeklyTarget: automation.promoWeeklyTarget,
          promoTimeZone: automation.promoTimeZone.trim(),
          socialPublishAfter: automation.socialPublishAfter.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر حفظ قيم التشغيل.");
      const previous = payload.previous;
      setAutomationMessage({
        text: previous?.program
          ? `تم الحفظ. البرنامج المحفوظ سابقًا: ${previous.program === "quran-adhkar-series" ? "سلسلة قرآن وأذكار" : "كل الأنواع"}`
          : "تم الحفظ. لم تكن هناك قيم محفوظة قبله؛ كان يُستخدم متغير البيئة.",
        ok: true,
      });
    } catch (cause) {
      setAutomationMessage({
        text: cause instanceof Error ? cause.message : "تعذر حفظ قيم التشغيل.",
        ok: false,
      });
    } finally {
      setAutomationBusy(false);
    }
  }

  async function savePublishDefault() {
    setPublishBusy(true);
    setPublishMessage(null);
    try {
      const response = await fetch("/api/admin/video/publish-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadPrivacy: publishPrivacy }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر حفظ النشر الافتراضي.");
      const previous = payload.previous?.uploadPrivacy ?? null;
      setPublishSaved(publishPrivacy);
      setPublishMessage({
        text: previous
          ? `تم الحفظ. القيمة التي كانت محفوظة قبله: ${previous === "public" ? "عام" : previous === "unlisted" ? "غير مدرج" : "خاص"}`
          : "تم الحفظ. لم تكن هناك قيمة محفوظة قبله؛ كان يُستخدم متغير البيئة.",
        ok: true,
      });
    } catch (cause) {
      setPublishMessage({
        text: cause instanceof Error ? cause.message : "تعذر حفظ النشر الافتراضي.",
        ok: false,
      });
    } finally {
      setPublishBusy(false);
    }
  }

  async function saveAudioDefault(body: Record<string, unknown>) {
    setAudioDefaultsBusy(true);
    setAudioDefaultsMessage(null);
    try {
      const response = await fetch("/api/admin/video/audio-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر حفظ الصوت الافتراضي.");
      const refreshed = await fetch("/api/admin/video/audio-defaults", { cache: "no-store" })
        .then(result => (result.ok ? result.json() : null))
        .catch(() => null);
      if (refreshed?.defaults) setAudioDefaults(refreshed.defaults);
      const previous = payload.previous;
      const replaced =
        previous && typeof previous === "object" && "voiceProfile" in previous
          ? String((previous as { voiceProfile: unknown }).voiceProfile)
          : typeof previous === "string"
            ? previous
            : null;
      setAudioDefaultsMessage({
        text: replaced
          ? `تم الحفظ. القيمة التي كانت محفوظة قبله: ${replaced === "rotate" ? "تناوب بين القراء" : replaced}`
          : "تم الحفظ. لم تكن هناك قيمة محفوظة قبله.",
        ok: true,
      });
    } catch (cause) {
      setAudioDefaultsMessage({
        text: cause instanceof Error ? cause.message : "تعذر حفظ الصوت الافتراضي.",
        ok: false,
      });
    } finally {
      setAudioDefaultsBusy(false);
    }
  }

  const hookChoices = useMemo(
    () => videoHookChoices({ category, audience: selectedAudience, style: hookStyle }),
    [category, selectedAudience, hookStyle],
  );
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
  const selectedCategory = CATEGORIES.find(item => item.id === category) ?? CATEGORIES[0];
  const selectedTemplate = compatibleTemplates.find(
    template => template.versionId === templateVersionId
  );
  const selectedClip = visibleClips.find(clip => clip.id === preferredClipId);
  const stepIndex = STEPS.findIndex(item => item.id === step);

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
      !compatibleTemplates.some(template => template.versionId === templateVersionId)
    ) {
      setTemplateVersionId("");
    }
  }, [templateVersionId, compatibleTemplates]);

  useEffect(() => {
    const fallback = getDefaultVideoVoiceProfile(
      selectedAudience === "kids" ? "kids" : category
    );
    setVoiceProfile(fallback.mode === "tts" ? fallback.id : "documentary_male_msa");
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
        if (!response.ok) throw new Error(data.error || "تعذر تحميل القوالب النشطة.");
        const templates = Array.isArray(data.templates) ? data.templates : [];
        const versions = Array.isArray(data.versions) ? data.versions : [];
        const activeOptions: ActiveTemplateOption[] = versions
          .filter((version: { status?: string }) => version.status === "active")
          .flatMap(
            (version: { id?: string; template_id?: string; version?: number }) => {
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
          setError(cause instanceof Error ? cause.message : "تعذر تحميل القوالب النشطة.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setTemplatesLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    // A reuse from the saved-videos list sets the category and the fields in the
    // same commit; this effect must not clear what it just restored.
    const restoring = reuseGuard.current;
    reuseGuard.current = false;
    if (!restoring) {
      setSourceId("");
      setSources([]);
      setNarration("");
      setTitle("");
      setDescription("");
      setMessage(null);
      setError(null);
    }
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
          setError(cause instanceof Error ? cause.message : "تعذر تحميل المصادر.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourcesLoading(false);
      });
    return () => controller.abort();
  }, [category]);

  /**
   * The narration box follows its text: three rows when it is empty, as tall as
   * the verse or the message needs, capped before it takes the whole screen.
   * This is the same element for a picked verse and for the manual fallback, so
   * both paths get the same size.
   */
  useEffect(() => {
    const element = narrationRef.current;
    if (!element) return;
    element.style.height = "auto";
    const next = Math.min(Math.max(element.scrollHeight, 92), 340);
    element.style.height = `${next}px`;
  }, [narration, step]);

  const goTo = useCallback((id: StepId) => {
    setStep(id);
    if (typeof window !== "undefined")
      window.requestAnimationFrame(() => {
        stepRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
  }, []);

  const selectSource = useCallback((source: Source) => {
    setSourceId(source.id);
    setTitle(source.title);
    setDescription(source.sourceLabel);
    setNarration(source.text);
    setError(null);
    setMessage(`تم تحميل نص المصدر: ${source.title}`);
  }, []);

  const loadQuranAyah = useCallback(
    async (surahId: number, ayahNumber: number, collection?: QuranCollection, pick?: QuranCollectionPick) => {
      const ref = `${surahId}:${ayahNumber}`;
      setError(null);
      setMessage(null);
      setQuranLoadingRef(ref);
      setSourceLoading(true);
      try {
        const query = new URLSearchParams({
          category: "quran",
          surahId: String(surahId),
          ayahNumber: String(ayahNumber),
        });
        const response = await fetch(`/api/admin/video-generation/sources?${query}`, {
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر العثور على الآية.");
        selectSource(data.source as Source);
        setQuranSelection({ surahId, ayahNumber });
        setMessage(
          collection && pick
            ? `تم تحميل ${quranAyahLabel(pick)} من مجموعة «${collection.title}».`
            : `تم تحميل ${quranAyahLabel({ surahId, ayahNumber })} من المصحف.`
        );
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "تعذر تحميل الآية من المصدر.");
        return false;
      } finally {
        setQuranLoadingRef(null);
        setSourceLoading(false);
      }
    },
    [selectSource]
  );

  /**
   * One action: a situation goes in, and what comes out is the verse loaded from the mushaf,
   * a title and description derived from the pick's curated reason, and the review step - where
   * the operator still presses send. Nothing is created here, and nothing about the verse is
   * written: the reference is the collection's own curated pick.
   */
  const applySituationMatch = useCallback(
    async (match: QuranCollectionMatch) => {
      const pick = match.pick ?? recommendedPick(match.collection);
      if (!pick) {
        setError("هذه المجموعة ليس فيها آية جاهزة للتصوير بعد. اختر آية من مجموعة أخرى.");
        return;
      }
      const loaded = await loadQuranAyah(pick.surahId, pick.ayahNumber, match.collection, pick);
      if (!loaded) return;
      const text = deriveRequestText(match);
      setTitle(text.title);
      setDescription(text.description);
      setStep("send");
    },
    [loadQuranAyah]
  );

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
    const response = await fetch("/api/admin/video-generation/narration-upload", {
      method: "POST",
      headers: { "Content-Type": audioFile.type },
      body: audioFile,
    });
    const payload = await response.json().catch(() => ({}));
    if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath))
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

  /** Picks the saved source once its category list has loaded. */
  useEffect(() => {
    const wanted = pendingSourceId.current;
    if (!wanted || sourcesLoading) return;
    const match = visibleSources.find(source => source.id === wanted);
    if (match) {
      pendingSourceId.current = null;
      selectSource(match);
    } else if (visibleSources.length > 0) {
      pendingSourceId.current = null;
      setWarning(
        "المصدر المحفوظ لم يعد ضمن المصادر المنشورة لهذا النوع؛ اختر مصدرًا بديلًا قبل الإرسال."
      );
    }
  }, [visibleSources, sourcesLoading, selectSource]);

  /**
   * إعادة الاستخدام: a saved video hands its settings back to the form. The
   * religious text itself is never restored from the row; it is re-read from the
   * source, which is the same rule the worker applies at render time.
   */
  const reuseSavedVideo = useCallback(
    (row: SavedVideoRow) => {
      const settings =
        row.content && typeof row.content === "object"
          ? (row.content as Record<string, unknown>)
          : {};
      const nextCategory = (CATEGORIES.some(item => item.id === row.category)
        ? row.category
        : "other") as Category;

      setError(null);
      setWarning(null);
      if (nextCategory !== category) reuseGuard.current = true;
      setCategory(nextCategory);
      setTitle(row.title ?? "");
      setDescription(row.description ?? "");
      setFormat(settings.videoFormat === "horizontal" ? "horizontal" : "vertical");
      if (
        settings.hookStyle === "question" ||
        settings.hookStyle === "reflection" ||
        settings.hookStyle === "action" ||
        settings.hookStyle === "balanced"
      ) {
        setHookStyle(settings.hookStyle);
      if (typeof settings.hookLine === "string") setHookLine(settings.hookLine);
      }
      if (typeof settings.templateVersionId === "string") setTemplateVersionId(settings.templateVersionId);
      if (typeof settings.preferredClipId === "string") setPreferredClipId(settings.preferredClipId);
      if (typeof settings.voiceProfile === "string" && settings.voiceProfile !== "quran_reciter")
        setVoiceProfile(settings.voiceProfile);
      const savedLook = settings.composition as
        | { categories?: Record<string, VideoCompositionTuning> }
        | undefined;
      const savedTuning = savedLook?.categories?.[videoCompositionKey(nextCategory, selectedAudience)];
      if (savedTuning && Object.keys(savedTuning).length) {
        setLookTuning(savedTuning);
        setLookEnabled(true);
      } else {
        setLookTuning({});
        setLookEnabled(false);
      }

      const verse = typeof row.source_id === "string" ? /^quran:(\d+):(\d+)$/.exec(row.source_id) : null;
      if (verse) {
        const surahId = Number(verse[1]);
        const ayahNumber = Number(verse[2]);
        setManualSurahId(String(surahId));
        setManualAyahNumber(String(ayahNumber));
        setQuranSelection({ surahId, ayahNumber });
        void (async () => {
          await loadQuranAyah(surahId, ayahNumber);
          if (row.title) setTitle(row.title);
          if (row.description) setDescription(row.description);
          setMessage(`تم استرجاع إعدادات «${row.title}». راجع الآية ثم أرسل طلبًا جديدًا.`);
        })();
      } else {
        setQuranSelection(null);
        pendingSourceId.current =
          row.source_id && nextCategory !== "other" ? row.source_id : null;
        setMessage(`تم استرجاع إعدادات «${row.title}». راجع المصدر ثم أرسل طلبًا جديدًا.`);
      }
      goTo("story");
    },
    [category, selectedAudience, goTo, loadQuranAyah]
  );

  async function createRequest() {
    setError(null);
    setMessage(null);
    setWarning(null);
    // A quran pick that cannot be cut is refused here, before the request is sent, with the same sentence the
    // API returns. A pick that can be cut is not stopped: the source carries its measured window and the
    // render cuts the verse out of the recording.
    if (category === "quran" && quranSelection) {
      const refusal = manualQuranFilmRefusal(quranSelection);
      if (refusal) return setError(refusal);
    }
    if (title.trim().length < 3) return setError("اكتب عنوانًا واضحًا للفيديو.");
    if (description.trim().length < 5) return setError("أضف وصفًا موجزًا للفيديو.");
    if (isLocked && !sourceId)
      return setError("اختر نصًا منشورًا من قائمة المصادر أولًا.");
    if (!isLocked && narrationLength < 30) return setError("اكتب رسالة عامة لا تقل عن 30 حرفًا.");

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
          narration: isLocked ? undefined : narration.trim().replace(/\s+/g, " "),
          humanAudioUrl: humanAudioUrl || undefined,
          humanAudioAssetId: humanAudioUrl ? uploadedAudioAssetId : undefined,
          content: {
            renderer: "template",
            workflow: "ai-video-studio",
            videoFormat: format,
            hookStyle,
            hookLine:
              (hookChoices.includes(hookLine) || category === "other" ? hookLine.trim() : "") || undefined,
            templateVersionId: templateVersionId || undefined,
            preferredClipId: preferredClipId || undefined,
            voiceProfile,
            language: "ar",
            resolution: format === "vertical" ? "1080x1920" : "1920x1080",
            ...(lookEnabled && Object.keys(lookTuning).length
              ? {
                  composition: {
                    categories: {
                      [videoCompositionKey(category, selectedAudience)]: lookTuning,
                    },
                  },
                }
              : {}),
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر إنشاء طلب الفيديو.");
      if (payload.auditRecorded === true) {
        setMessage(
          humanAudioUrl
            ? "تم حفظ الطلب بالتسجيل البشري الذي رفعته. سيفحص العامل صلاحية الصوت والفيديو قبل اعتماد الناتج."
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
      setQuranSelection(null);
      setAudioFile(null);
      setUploadedAudioUrl("");
      setUploadedAudioAssetId("");
      setLibraryRefresh(tick => tick + 1);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم. حاول مرة أخرى."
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
        // A verse whose chapter has measured boundaries, so the film is that verse cut out of the recording
        // rather than the whole chapter under a verse's title. Al-Fatiha 1:1 was here and cannot be cut: the
        // chapter has a recording but no measurements, so the API refuses it with the timing sentence.
        title: "سورة الإخلاص، الآية ١",
        description: "فيلم آية من مصحف ذِكر بتلاوة موثقة، مقطوعة عند حدّي الآية المقيسين.",
        sourceId: "quran:112:1",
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
        if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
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
      if (created > 0) setLibraryRefresh(tick => tick + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إنشاء دفعة الفيديوهات.");
    } finally {
      setBatchLoading(false);
    }
  }

  const panelStyle: CSSProperties = {
    background: "var(--s-panel)",
    borderColor: "var(--s-line)",
  };
  const fieldStyle: CSSProperties = {
    background: "var(--s-panel-sunk)",
    borderColor: "var(--s-line-strong)",
    color: "var(--s-ink)",
  };
  const fieldClass =
    "w-full rounded-lg border px-3 py-2 text-sm outline-none placeholder:opacity-60";

  return (
    <div
      style={{ ...STUDIO_TOKENS[theme], background: "var(--s-ground)" }}
      data-studio-theme={theme}
      className="min-h-full rounded-2xl p-4 md:p-6 lg:p-8"
      dir="rtl"
    >
      <div className="space-y-6">
        {/* The page above this island already carries the title «استوديو الفيديو» with the same
            kicker, so this block is a section heading, not a second page title: one h1 per page,
            and the studio's own name is not repeated as an eyebrow two lines under itself. */}
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-xl font-bold md:text-2xl" style={{ color: "var(--s-accent-strong)" }}>
              استوديو إنتاج الفيديو
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-7" style={{ color: "var(--s-ink-soft)" }}>
              ست خطوات بالترتيب: نوع الفيديو، ثم السيناريو، ثم القالب، ثم الصوت،
              ثم المشهد، ثم الإرسال. النص الديني يُقرأ من مصدره ولا يُكتب هنا.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => goTo("story")}>
              ابدأ فيديو جديد
            </Button>
            <Link
              href="/admin/video/requests"
              className="rounded-xl border px-4 py-2 text-sm transition"
              style={{ borderColor: "var(--s-line-strong)", color: "var(--s-accent-strong)" }}
            >
              متابعة طابور الفيديوهات
            </Link>
          </div>
        </header>

        <section aria-label="ملخص التشغيل" className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border px-4 py-3" style={panelStyle}>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              الهدف اليومي
            </p>
            <p className="mt-1 text-lg font-bold" style={{ color: "var(--s-ink)" }}>
              {dailyTarget === null ? "غير مضبوط" : dailyTarget}
              <span className="ms-1 text-[11px] font-normal" style={{ color: "var(--s-ink-faint)" }}>
                الحد الأقصى {DAILY_SHORT_VIDEO_CAP}
              </span>
            </p>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              القيمة التي يقرأها المصنع، وتُضبط في «المصنع»
            </p>
            {dailyCap ? (
              <p
                className="mt-1 text-[11px] leading-5"
                style={{ color: targetExceedsCap({ target: dailyTarget, cap: dailyCap }) ? "var(--s-warn)" : "var(--s-ink-faint)" }}
              >
                {dailyCap.sentenceAr}
                {targetExceedsCap({ target: dailyTarget, cap: dailyCap })
                  ? " الهدف أكبر من ذلك، فلن يصل إليه المصنع مهما عمل: السقف هو ما يمكن جدولته."
                  : ""}
              </p>
            ) : null}
          </div>
          <div className="rounded-2xl border px-4 py-3" style={panelStyle}>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              مواعيد النشر — القاهرة
            </p>
            <p className="mt-1 flex flex-wrap gap-x-2 text-sm font-bold" style={{ color: "var(--s-ink)" }}>
              {publishSlots === null ? (
                <span style={{ color: "var(--s-warn)" }}>تعذر قراءة المواعيد</span>
              ) : publishSlots.length === 0 ? (
                <span style={{ color: "var(--s-warn)" }}>لا موعد مضبوط بعد</span>
              ) : (
                publishSlots.map(slot => <span key={slot}>{slot}</span>)
              )}
            </p>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              {publishSlots === null
                ? "من جدول المواعيد، ولم يُقرأ الآن"
                : `${publishSlots.length} مواعيد من جدول المواعيد نفسه الذي يقرأه المُجدوِل`}
            </p>
          </div>
          <div className="rounded-2xl border px-4 py-3" style={panelStyle}>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              المنصات المفعلة
            </p>
            <p className="mt-1 text-sm font-bold" style={{ color: "var(--s-ink)" }}>
              YouTube Shorts + Facebook Reels
            </p>
            <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              نسخة واحدة تُعاد على المنصتين
            </p>
          </div>
        </section>

        <nav aria-label="خطوات الإنشاء" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((item, index) => {
            const active = item.id === step;
            const done = index < stepIndex;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => goTo(item.id)}
                className="rounded-xl border px-3 py-2.5 text-right transition"
                style={{
                  borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                  background: active ? "var(--s-accent-soft)" : "transparent",
                }}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold"
                    style={{
                      background: active || done ? "var(--s-accent)" : "transparent",
                      color: active || done ? "var(--s-accent-ink)" : "var(--s-ink-faint)",
                      border: active || done ? "none" : "1px solid var(--s-line-strong)",
                    }}
                  >
                    {done ? "✓" : index + 1}
                  </span>
                  <span className="text-[13px] font-bold" style={{ color: active ? "var(--s-accent-strong)" : "var(--s-ink)" }}>
                    {item.title}
                  </span>
                </span>
                <span className="mt-1 block text-[10px] leading-4" style={{ color: "var(--s-ink-faint)" }}>
                  {item.hint}
                </span>
              </button>
            );
          })}
        </nav>

        <div
          ref={stepRef}
          className="scroll-mt-24 rounded-2xl border p-4 sm:p-6"
          style={{ ...panelStyle, background: "var(--s-panel)" }}
        >
          {/* The refusal a source answers with belongs on the step where the pick is made. These sat inside
              the review step, so a verse that cannot be cut was refused by the route and the screen the
              operator was looking at said nothing at all. */}
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border px-3 py-2.5 text-sm"
              style={{ borderColor: "var(--s-bad)", background: "var(--s-bad-bg)", color: "var(--s-bad)" }}
            >
              {error}
            </div>
          )}
          {message && (
            <div
              role="status"
              className="mb-4 rounded-lg border px-3 py-2.5 text-sm"
              style={{ borderColor: "var(--s-good)", background: "var(--s-good-bg)", color: "var(--s-good)" }}
            >
              {message}
            </div>
          )}
          {step === "type" && (
            <section aria-label="نوع الفيديو" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                  نوع الفيديو
                </h2>
                <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                  النوع يحدد المصادر والقوالب والصوت المتاح في الخطوات التالية
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {CATEGORIES.map(item => {
                  const active = category === item.id;
                  const blocked = Boolean(item.unavailable);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      aria-disabled={blocked}
                      disabled={blocked}
                      onClick={() => {
                        if (!blocked) setCategory(item.id);
                      }}
                      className="flex flex-col rounded-xl border p-3 text-right transition disabled:cursor-not-allowed"
                      style={{
                        borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                        // A disabled card reads as disabled by receding, not by fading its text. The
                        // two candidates were rendered side by side on the live card on 2026-12-17: a
                        // dashed border read as an empty slot ("nothing here yet"), and a solid border
                        // in a stronger weight read as emphasis on the option that cannot be used -
                        // worse than either. A sunk body recedes in the language the rest of the
                        // studio already uses, and it leaves the ink at full strength, which is what
                        // the badge and the note need: they measured 3.14:1 and 4.34:1 under the old
                        // subtree fade, at exactly the moment a person needs to read why.
                        background: blocked ? "var(--s-panel-sunk)" : active ? "var(--s-accent-soft)" : "transparent",
                      }}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-base"
                          style={{
                            background: active ? "var(--s-accent)" : "var(--s-panel-sunk)",
                            color: active ? "var(--s-accent-ink)" : "var(--s-accent-strong)",
                          }}
                        >
                          <TypeGlyph id={item.id} />
                        </span>
                        <span
                          className="rounded-full border px-2 py-0.5 text-[10px]"
                          style={{
                            borderColor: blocked ? "var(--s-line-strong)" : "var(--s-line)",
                            // The badge is the one line that says why the card cannot be used, and at
                            // 10px it is the smallest text on the card. It gets the solid ink and a
                            // sunk chip rather than the faint ink: 58% cream at 10px measured 4.56:1
                            // before the card's opacity was even counted.
                            background: blocked ? "var(--s-panel-sunk)" : "transparent",
                            color: blocked ? "var(--s-ink)" : "var(--s-ink-faint)",
                          }}
                        >
                          {blocked ? "غير متاح الآن" : item.badge}
                        </span>
                      </span>
                      <span className="mt-2 text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                        {item.title}
                      </span>
                      <span className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                        {blocked ? item.unavailable : item.description}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => goTo("story")}>
                  التالي: السيناريو والموضوع
                </Button>
              </div>
            </section>
          )}

          {step === "story" && (
            <section aria-label="السيناريو والموضوع" className="space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                  السيناريو والموضوع
                </h2>
                <span
                  className="rounded-full border px-2 py-0.5 text-[11px]"
                  style={{ borderColor: "var(--s-line)", color: "var(--s-accent-strong)" }}
                >
                  {selectedCategory.title}
                </span>
              </div>

              {category === "quran" && (
                <div className="space-y-3">
                  {/* The path films a verse, not a chapter: the pick is cut out of the recording at the
                      measured boundary. The line says which verses that covers, so a pick that cannot be cut
                      is understood before it is made. */}
                  <p
                    role="status"
                    className="rounded-xl border px-3 py-2.5 text-[12px] leading-6 text-brand-cream/75"
                    style={{ borderColor: "var(--s-line)" }}
                  >
                    فيلم الآية يُقطع من التلاوة عند الحدّ المقيس لبدايتها ونهايتها. السور التي قِيست حدود
                    آياتها تُصوَّر آيةً آية، وغيرها يُرفض بسبب مكتوب بدل أن يُقدَّر الحدّ.
                  </p>
                  <div>
                    <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                      اختر الآية من مجموعة جاهزة
                    </p>
                    <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                      أربع زوايا: موقف، إحساس، زمن، موضوع. كل مجموعة ترشّح آية
                      واحدة وتبيّن لماذا تناسب المقام، وتختار غيرها إن أردت.
                    </p>
                  </div>
                  <QuranSituationMatcher
                    disabled={sourceLoading || loading}
                    onApply={applySituationMatch}
                  />

                  <QuranVersePicker
                    selected={quranSelection}
                    loadingRef={quranLoadingRef}
                    disabled={sourceLoading || loading}
                    onPick={(pick, collection) =>
                      void loadQuranAyah(pick.surahId, pick.ayahNumber, collection, pick)
                    }
                  />

                  {quranSelection && (
                    <div
                      className="rounded-xl border px-3 py-2.5"
                      style={{ borderColor: "var(--s-accent)", background: "var(--s-accent-soft)" }}
                    >
                      <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                        الآية المختارة الآن
                      </p>
                      <p className="mt-0.5 text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                        {quranAyahLabel(quranSelection)}
                        {title ? ` — ${title}` : ""}
                      </p>
                    </div>
                  )}

                  {quranSelection && manualQuranFilmNotice(quranSelection) ? (
                    // Said before the form is filled, not after it is submitted: an ayah the worker already
                    // films will be refused, and an operator should know that while choosing rather than
                    // after writing a title. The rule and its reasoning are in quran-manual-film-policy.ts.
                    <p
                      role="status"
                      className="rounded-xl border border-amber-300/25 bg-amber-300/5 px-3 py-2.5 text-[12px] leading-6 text-brand-cream/75"
                    >
                      {manualQuranFilmNotice(quranSelection)}
                    </p>
                  ) : null}

                  <div className="rounded-xl border" style={{ borderColor: "var(--s-line)" }}>
                    <button
                      type="button"
                      aria-expanded={manualOpen}
                      onClick={() => setManualOpen(open => !open)}
                      className="flex w-full items-center justify-between px-3 py-2 text-right"
                    >
                      <span className="text-[13px] font-bold" style={{ color: "var(--s-ink)" }}>
                        اختيار يدوي برقم السورة والآية
                      </span>
                      <span aria-hidden="true" className="text-xs" style={{ color: "var(--s-ink-faint)" }}>
                        {manualOpen ? "▲" : "▼"}
                      </span>
                    </button>
                    {manualOpen && (
                      <div className="border-t px-3 py-3" style={{ borderColor: "var(--s-line)" }}>
                        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                            رقم السورة
                            <input
                              inputMode="numeric"
                              min={1}
                              max={114}
                              value={manualSurahId}
                              onChange={event => setManualSurahId(event.target.value)}
                              className={`${fieldClass} mt-1`}
                              style={fieldStyle}
                            />
                          </label>
                          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                            رقم الآية
                            <input
                              inputMode="numeric"
                              min={1}
                              value={manualAyahNumber}
                              onChange={event => setManualAyahNumber(event.target.value)}
                              className={`${fieldClass} mt-1`}
                              style={fieldStyle}
                            />
                          </label>
                          <Button
                            variant="outline"
                            className="self-end"
                            disabled={sourceLoading}
                            onClick={() =>
                              void loadQuranAyah(
                                Number(manualSurahId),
                                Number(manualAyahNumber)
                              )
                            }
                          >
                            {sourceLoading ? "جارٍ التحميل…" : "تحميل من المصحف"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(category === "hadith" || category === "dua") && (
                <div
                  className="rounded-xl border px-3 py-2 text-[11px] leading-6"
                  style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)", color: "var(--s-ink-soft)" }}
                >
                  الاختيار بالموقف غير متاح للحديث والدعاء بعد. المحتوى الموثق منهما قليل جدًا — حديثان
                  ودعاءان — وأي مطابق على هذا العدد سيجيب دائمًا ويكون مخطئًا في الغالب. اختر الآن من
                  المحتوى المنشور، والمطابقة بالموقف تأتي بعد أن يكبر المحتوى.
                </div>
              )}

              {category !== "quran" && category !== "other" && (
                <div>
                  <label htmlFor="source-select" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                    اختر محتوى منشورًا ذا مصدر
                  </label>
                  <select
                    id="source-select"
                    value={sourceId}
                    onChange={event => {
                      const source = visibleSources.find(item => item.id === event.target.value);
                      if (source) selectSource(source);
                      else {
                        setSourceId("");
                        setNarration("");
                      }
                    }}
                    disabled={sourcesLoading || visibleSources.length === 0}
                    className="w-full rounded-lg border px-3 py-2.5 text-sm disabled:opacity-50"
                    style={{
                      borderColor: "var(--s-line-strong)",
                      background: "var(--s-panel-sunk)",
                      color: "var(--s-ink)",
                    }}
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
                  <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                    النص المعروض للقراءة فقط؛ لا تُقبل صياغة يدوية بديلة للنص
                    المنسوب إلى مصدر ديني.
                  </p>
                </div>
              )}

              {category === "other" && (
                <div
                  className="rounded-xl border px-3 py-2.5 text-[13px] leading-6"
                  style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)", color: "var(--s-ink-soft)" }}
                >
                  هذا المسار للرسائل العامة فقط، وليس لإضافة آيات أو أحاديث أو
                  أذكار من دون مصدر. لا يضيف النظام اقتباسًا دينيًا من تلقاء نفسه.
                </div>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="narration" className="text-sm" style={{ color: "var(--s-ink-soft)" }}>
                    {isLocked ? "النص الأصلي من المصدر (للقراءة فقط)" : "نص الرسالة العامة"}
                  </label>
                  <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                    {narrationLength} حرفًا
                  </span>
                </div>
                <textarea
                  ref={narrationRef}
                  id="narration"
                  value={narration}
                  onChange={event => setNarration(event.target.value)}
                  readOnly={isLocked}
                  rows={3}
                  maxLength={8000}
                  className="w-full resize-none overflow-y-auto rounded-xl border px-3 py-2.5 text-sm leading-8 outline-none read-only:opacity-90"
                  style={{
                    borderColor: "var(--s-line-strong)",
                    background: "var(--s-panel-sunk)",
                    color: "var(--s-ink)",
                    minHeight: 92,
                  }}
                  placeholder={
                    isLocked
                      ? "اختر آية أو مصدرًا منشورًا ليظهر النص هنا…"
                      : "اكتب رسالة عامة أصيلة؛ لا تنسبها إلى القرآن أو الحديث."
                  }
                />
                {sourceId && isLocked && (
                  <a
                    href={
                      visibleSources.find(source => source.id === sourceId)?.sourceUrl ||
                      (category === "quran" && quranSelection
                        ? `https://quran.com/${quranSelection.surahId}/${quranSelection.ayahNumber}`
                        : "#")
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[11px] underline-offset-4 hover:underline"
                    style={{ color: "var(--s-accent-strong)" }}
                  >
                    فتح مرجع المحتوى
                  </a>
                )}
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label htmlFor="video-title" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                    عنوان الفيديو
                  </label>
                  <input
                    id="video-title"
                    value={title}
                    onChange={event => setTitle(event.target.value)}
                    maxLength={180}
                    placeholder="عنوان واضح وجذاب من دون وعود مضللة"
                    className={fieldClass}
                    style={fieldStyle}
                  />
                </div>
                <div>
                  <label htmlFor="video-description" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                    الوصف والمصدر
                  </label>
                  <input
                    id="video-description"
                    value={description}
                    onChange={event => setDescription(event.target.value)}
                    maxLength={1000}
                    placeholder="ملخص قصير أو مرجع المصدر"
                    className={fieldClass}
                    style={fieldStyle}
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => goTo("type")}>
                  السابق: نوع الفيديو
                </Button>
                <Button variant="primary" onClick={() => goTo("look")}>
                  التالي: القالب والمقاس
                </Button>
              </div>
            </section>
          )}

          {step === "look" && (
            <section aria-label="القالب والمقاس" className="space-y-5">
              <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                القالب والمقاس
              </h2>

              <div role="group" aria-label="جمهور الفيديو">
                <span className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                  جمهور الفيديو
                </span>
                <div className="flex gap-2">
                  {(["general", "kids"] as const).map(option => {
                    const disabled = option === "kids" && !kidsAvailable;
                    const active = selectedAudience === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => setAudienceChoice(option)}
                        className="rounded-full border px-4 py-1.5 text-sm transition disabled:opacity-40"
                        style={{
                          borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                          background: active ? "var(--s-accent-soft)" : "transparent",
                          color: active ? "var(--s-accent-strong)" : "var(--s-ink-soft)",
                        }}
                      >
                        {option === "kids" ? "أطفال" : "عام"}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                  الاختيار يحدد المصادر والقوالب والمشاهد والصوت المتاحة. فيديوهات
                  الأطفال تتاح من قسم القصص فقط وتمر بفحص الأطفال الآلي ولا تُعتمد
                  يدويًا.
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {(["vertical", "horizontal"] as const).map(option => {
                  const active = format === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFormat(option)}
                      className="flex items-center gap-3 rounded-xl border p-3 text-right transition"
                      style={{
                        borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                        background: active ? "var(--s-accent-soft)" : "transparent",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="shrink-0 rounded-md border"
                        style={{
                          width: option === "vertical" ? 20 : 32,
                          height: option === "vertical" ? 32 : 18,
                          borderColor: active ? "var(--s-accent)" : "var(--s-line-strong)",
                        }}
                      />
                      <span>
                        <span className="block text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                          {option === "vertical" ? "9:16 — ريلز وشورتس" : "16:9 — يوتيوب أفقي"}
                        </span>
                        <span className="block text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                          {option === "vertical" ? "1080×1920 — الافتراضي للنشر اليومي" : "1920×1080 — للمقاطع الطويلة"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label htmlFor="video-template-version" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                  نسخة القالب النشط
                </label>
                <select
                  id="video-template-version"
                  value={templateVersionId}
                  onChange={event => setTemplateVersionId(event.target.value)}
                  disabled={templatesLoading || compatibleTemplates.length === 0}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm disabled:opacity-50"
                  style={{
                    borderColor: "var(--s-line-strong)",
                    background: "var(--s-panel-sunk)",
                    color: "var(--s-ink)",
                  }}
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
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                  يمكن اختيار إصدار نشط ومعتمد فقط. الإصدار المختار يُثبّت داخل
                  الطلب ولا يتغير إذا تم تفعيل نسخة أخرى لاحقًا.
                </p>
              </div>

              <div className="rounded-xl border" style={{ borderColor: "var(--s-line)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <label className="flex items-center gap-2 text-sm" style={{ color: "var(--s-ink)" }}>
                    <input
                      type="checkbox"
                      checked={lookEnabled}
                      onChange={event => {
                        setLookEnabled(event.target.checked);
                        if (!event.target.checked) setLookTuning({});
                      }}
                      style={{ accentColor: "var(--s-accent)" }}
                    />
                    تخصيص شكل هذا الفيديو
                  </label>
                  <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                    {lookEnabled
                      ? `${Object.keys(lookTuning).length} ضبطًا مخصصًا`
                      : "يستخدم شكل القالب كما هو"}
                  </span>
                </div>
                {lookEnabled && (
                  <div className="border-t px-3 py-3" style={{ borderColor: "var(--s-line)" }}>
                    <LookSettingsPanel
                      category={category}
                      categoryLabel={selectedCategory.title}
                      audience={selectedAudience}
                      format={format}
                      title={title}
                      sampleText={narration}
                      tuning={lookTuning}
                      onChange={patch => setLookTuning(current => ({ ...current, ...patch }))}
                      onReset={() => setLookTuning({})}
                      savedDefault={
                        lookDefaults?.categories?.[videoCompositionKey(category, selectedAudience)] ?? null
                      }
                      onSaveDefault={async tuning => {
                        const key = videoCompositionKey(category, selectedAudience);
                        try {
                          const response = await fetch("/api/admin/video/look-defaults", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ key, tuning }),
                          });
                          const payload = await response.json().catch(() => ({}));
                          if (!response.ok)
                            return { ok: false, error: payload.error || "تعذر حفظ الشكل الافتراضي." };
                          setLookDefaults(current => ({
                            ...(current ?? {}),
                            categories: {
                              ...(current?.categories ?? {}),
                              [key]: tuning,
                            },
                          }));
                          if (payload.auditRecorded === false) {
                            setWarning(
                              "حُفظ الشكل الافتراضي، لكن تعذر تأكيد تسجيله في سجل التدقيق. لا تكرر الحفظ؛ اطلب مراجعة سجل الإدارة."
                            );
                          }
                          return { ok: true, previous: (payload.previous ?? null) as VideoCompositionTuning | null };
                        } catch {
                          return { ok: false, error: "تعذر الاتصال بالخادم." };
                        }
                      }}
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="video-hook-style" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                  أسلوب الافتتاحية — أول 3 ثوانٍ
                </label>
                <select
                  id="video-hook-style"
                  value={hookStyle}
                  onChange={event => setHookStyle(event.target.value as HookStyle)}
                  disabled={loading || batchLoading}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: "var(--s-line-strong)",
                    background: "var(--s-panel-sunk)",
                    color: "var(--s-ink)",
                  }}
                >
                  <option value="balanced">متوازن — اختيار تلقائي حسب نوع المحتوى</option>
                  <option value="question">سؤال يفتح فضول المشاهد</option>
                  <option value="reflection">تأمل هادئ يناسب المحتوى الإيماني</option>
                  <option value="action">خطوة عملية قابلة للتطبيق</option>
                </select>
              </div>

              <div>
                <label htmlFor="video-hook-line" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                  الافتتاحية المنطوقة — الجملة الأولى في الفيديو
                </label>
                <select
                  id="video-hook-line"
                  value={hookChoices.includes(hookLine) ? hookLine : ""}
                  onChange={event => setHookLine(event.target.value)}
                  disabled={loading || batchLoading}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: "var(--s-line-strong)",
                    background: "var(--s-panel-sunk)",
                    color: "var(--s-ink)",
                  }}
                >
                  <option value="">تلقائي — يختار من قائمة التصنيف</option>
                  {hookChoices.map((line, index) => (
                    <option key={line} value={line}>
                      {`${index + 1}. ${line}`}
                    </option>
                  ))}
                </select>
                {category === "other" ? (
                  <>
                    <input
                      id="video-hook-written"
                      value={hookChoices.includes(hookLine) ? "" : hookLine}
                      onChange={event => setHookLine(event.target.value)}
                      maxLength={140}
                      placeholder="أو اكتب افتتاحية خاصة بك"
                      disabled={loading || batchLoading}
                      className="mt-2 w-full rounded-lg border px-3 py-2.5 text-sm"
                      style={{
                        borderColor: "var(--s-line-strong)",
                        background: "var(--s-panel-sunk)",
                        color: "var(--s-ink)",
                      }}
                    />
                    <p className="mt-1 text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                      الافتتاحية المكتوبة متاحة للرسائل الحرة فقط؛ نصوص القرآن والحديث والدعاء والذكر تختار من قائمتها وحدها.
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                    هذه الجملة من قائمة التصنيف المعتمدة؛ لا يمكن كتابة افتتاحية حرة بجوار نص منقول من المصدر.
                  </p>
                )}
              </div>

              <div
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              >
                <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                  حدّ المدة — {MAX_AUTO_VIDEO_SECONDS} ثانية
                </p>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  التوليد يقيس الصوت الفعلي بعد التعليق. إذا تجاوز الصوت {MAX_AUTO_VIDEO_SECONDS} ثانية يفشل الطلب
                  برسالة تذكر المدة الفعلية والحد، ولا يُقص الصوت ولا يُسرَّع، لأن القص يقطع نصًا منقولًا من منتصفه.
                  الحد مأخوذ من ثابت الرندر نفسه، فلا يختلف عما سيطبَّق فعلًا.
                </p>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  البرامج الطويلة (١٢٠ و١٣٥ ثانية) تُمنح من الخادم لليل وهادي فقط؛ لا يمكن اختيارها من هذه الصفحة.
                  ومدة ١٠–٤٥ ثانية المستخدمة في الرندر ليست مدة مستهدفة يختارها المستخدم، بل أرضية تُستخدم عند غياب الصوت.
                </p>
              </div>

              <div
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              >
                <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                  الصوت الافتراضي للأتمتة
                </p>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  يُطبَّق على الفيديوهات التلقائية التي لا تحدد صوتًا بنفسها؛ اختيار الصوت داخل الفيديو نفسه يبقى الأقوى.
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                    صوت هذا التصنيف ({selectedCategory.title})
                    <select
                      value={
                        audioDefaults?.categories?.[category as VideoAudioDefaultCategory]?.voiceProfile ??
                        VIDEO_VOICE_PROFILES.filter(profile =>
                          videoAudioVoiceAllowedForCategory(category, profile.id),
                        )[0]?.id ??
                        ""
                      }
                      onChange={event => setVoiceProfile(event.target.value)}
                      disabled={loading || audioDefaultsBusy}
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                      style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                    >
                      {VIDEO_VOICE_PROFILES.filter(profile =>
                        videoAudioVoiceAllowedForCategory(category, profile.id),
                      ).map(profile => (
                        <option key={profile.id} value={profile.id}>
                          {profile.labelAr}
                        </option>
                      ))}
                    </select>
                  </label>
                  {category === "quran" && (
                    <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                      القارئ في فيديوهات القرآن التلقائية
                      <select
                        value={audioDefaults?.quranReciter ?? "rotate"}
                        onChange={event => void saveAudioDefault({ quranReciter: event.target.value })}
                        disabled={loading || audioDefaultsBusy}
                        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                      >
                        <option value="rotate">تناوب بين القراء الموثقين</option>
                        {QURAN_VIDEO_RECITERS.map(reciter => (
                          <option key={reciter.code} value={reciter.code}>
                            {reciter.nameAr}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={audioDefaultsBusy || loading}
                    onClick={() => void saveAudioDefault({ category, voiceProfile })}
                    className="rounded-lg border px-3 py-1 text-[11px] font-bold disabled:opacity-50"
                    style={{ borderColor: "var(--s-accent)", color: "var(--s-ink)" }}
                  >
                    {audioDefaultsBusy ? "جارٍ الحفظ…" : "اجعل هذا الصوت هو الافتراضي لهذا التصنيف"}
                  </button>
                  <span className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                    {audioDefaults?.categories?.[category as VideoAudioDefaultCategory]?.voiceProfile
                      ? `المحفوظ الآن: ${audioDefaults.categories[category as VideoAudioDefaultCategory]?.voiceProfile}`
                      : "لا يوجد صوت محفوظ لهذا التصنيف؛ يُستخدم الافتراضي من الكود."}
                  </span>
                </div>
                {audioDefaultsMessage && (
                  <p
                    className="mt-1 text-[11px]"
                    style={{ color: audioDefaultsMessage.ok ? "var(--s-good)" : "var(--s-bad)" }}
                  >
                    {audioDefaultsMessage.text}
                  </p>
                )}
              </div>

              <div
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              >
                <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                  تشغيل الأتمتة
                </p>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  البرنامج الذي تنتجه الدفعة التلقائية، ووتيرة الفيديوهات الترويجية، والمنطقة الزمنية، وحد النشر الاجتماعي.
                  القيم المحفوظة هنا تتقدّم على متغيرات البيئة، والبيئة تبقى بديلًا عند غيابها.
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                    البرنامج
                    <select
                      value={automation.program}
                      onChange={event => setAutomation({ ...automation, program: event.target.value })}
                      disabled={automationBusy}
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                      style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                    >
                      {VIDEO_AUTOMATION_PROGRAMS.map(program => (
                        <option key={program} value={program}>
                          {program === "quran-adhkar-series" ? "سلسلة قرآن وأذكار" : "كل الأنواع (قرآن، حديث، دعاء، أذكار، قصة، أطفال)"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                    هدف الفيديوهات الترويجية أسبوعيًا
                    <input
                      type="number"
                      min={0}
                      max={2}
                      value={automation.promoWeeklyTarget}
                      onChange={event =>
                        setAutomation({ ...automation, promoWeeklyTarget: Number(event.target.value) || 0 })
                      }
                      disabled={automationBusy}
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                      style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                    />
                  </label>
                  <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                    المنطقة الزمنية (IANA)
                    <input
                      value={automation.promoTimeZone}
                      onChange={event => setAutomation({ ...automation, promoTimeZone: event.target.value })}
                      disabled={automationBusy}
                      placeholder="Africa/Cairo"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                      style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                    />
                  </label>
                  <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                    حد النشر الاجتماعي (ISO، اتركه فارغًا للافتراضي)
                    <input
                      value={automation.socialPublishAfter}
                      onChange={event => setAutomation({ ...automation, socialPublishAfter: event.target.value })}
                      disabled={automationBusy}
                      placeholder="2026-12-01T20:00:00Z"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                      style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                    />
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={automationBusy}
                    onClick={() => void saveAutomationDefaults()}
                    className="rounded-lg border px-3 py-1 text-[11px] font-bold disabled:opacity-50"
                    style={{ borderColor: "var(--s-accent)", color: "var(--s-ink)" }}
                  >
                    {automationBusy ? "جارٍ الحفظ…" : "احفظ قيم التشغيل"}
                  </button>
                </div>
                {automationMessage && (
                  <p className="mt-1 text-[11px]" style={{ color: automationMessage.ok ? "var(--s-good)" : "var(--s-bad)" }}>
                    {automationMessage.text}
                  </p>
                )}
              </div>

              <div
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              >
                <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                  النشر الافتراضي
                </p>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  خصوصية الرفع إلى يوتيوب للفيديوهات التلقائية. لا يُرفع أي فيديو لم يجتز فحوص QA، وهذا الخيار يحدد
                  ظهوره بعد اجتيازها فقط.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={publishPrivacy}
                    onChange={event => setPublishPrivacy(event.target.value)}
                    disabled={publishBusy}
                    className="rounded-lg border px-2 py-1.5 text-[12px]"
                    style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                  >
                    <option value="public">عام — يظهر للجميع</option>
                    <option value="unlisted">غير مدرج — بالرابط فقط</option>
                    <option value="private">خاص — لا يظهر</option>
                  </select>
                  <button
                    type="button"
                    disabled={publishBusy}
                    onClick={() => void savePublishDefault()}
                    className="rounded-lg border px-3 py-1 text-[11px] font-bold disabled:opacity-50"
                    style={{ borderColor: "var(--s-accent)", color: "var(--s-ink)" }}
                  >
                    {publishBusy ? "جارٍ الحفظ…" : "احفظ النشر الافتراضي"}
                  </button>
                  <span className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                    {publishSaved
                      ? `المحفوظ الآن: ${publishSaved === "public" ? "عام" : publishSaved === "unlisted" ? "غير مدرج" : "خاص"}`
                      : "لا يوجد صف محفوظ؛ يُستخدم متغير البيئة."}
                  </span>
                </div>
                {publishMessage && (
                  <p className="mt-1 text-[11px]" style={{ color: publishMessage.ok ? "var(--s-good)" : "var(--s-bad)" }}>
                    {publishMessage.text}
                  </p>
                )}
              </div>

              <div
                className="rounded-lg border px-3 py-2.5"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              >
                <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                  غير متاح بعد — ولماذا
                </p>
                <ul className="mt-1 space-y-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  <li>• بطاقة النهاية: تُرسل في الطلب ولا يقرأها الرندر بعد؛ عرضها كمفتاح اليوم يعني مفتاحًا لا يغيّر شيئًا.</li>
                  <li>• الانتقالات: الانتقال الوحيد المنفّذ هو التلاشي، ويأتي من القصة المصوّرة تلقائيًا، فلا يوجد ما يُختار.</li>
                  <li>• إطفاء الترجمة: الرندر يحرق الترجمة دائمًا؛ المفتاح المرسل لا يُقرأ.</li>
                  <li>• ثواني الافتتاحية: طول الجملة الأولى يحدده توقيت الترجمة، لا رقم يُضبط.</li>
                  <li>• القصة المصوّرة: تُبنى تلقائيًا لكل فيديو عادي، وتُستثنى المعاينات وبرامج ليل وهادي والنبي.</li>
                  <li>• الموسيقى الخلفية: لا يوجد أي مسار موسيقي في الرندر أصلًا، ولا توجد مكتبة مرخّصة للاستخدام التجاري؛ إضافتها قدرة جديدة لا إعداد.</li>
                  <li>• مستوى الصوت والمزج: الرندر يخلط مسارًا واحدًا (التعليق) ولا يقرأ أي مستوى أو مزج من الطلب.</li>
                  <li>• المؤثرات الصوتية: غير مبنية، ومنعها مفروض في مسار إنتاج الأطفال أصلًا.</li>
                </ul>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  هذه ليست إعدادات مخفية، بل قدرات غير مبنية؛ ستظهر هنا حين يقرأها الرندر فعلًا.
                </p>
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => goTo("story")}>
                  السابق: السيناريو
                </Button>
                <Button variant="primary" onClick={() => goTo("voice")}>
                  التالي: الصوت
                </Button>
              </div>
            </section>
          )}

          {step === "voice" && (
            <section aria-label="الصوت" className="space-y-5">
              <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                الصوت
              </h2>

              {category !== "quran" ? (
                <>
                  <div>
                    <label htmlFor="video-voice-profile" className="mb-1 block text-sm" style={{ color: "var(--s-ink-soft)" }}>
                      صوت الراوي
                    </label>
                    <select
                      id="video-voice-profile"
                      value={voiceProfile}
                      onChange={event => setVoiceProfile(event.target.value)}
                      disabled={loading || voiceOptions.length === 0}
                      className="w-full rounded-lg border px-3 py-2.5 text-sm disabled:opacity-50"
                      style={{
                        borderColor: "var(--s-line-strong)",
                        background: "var(--s-panel-sunk)",
                        color: "var(--s-ink)",
                      }}
                    >
                      {voiceOptions.map(profile => (
                        <option key={profile.id} value={profile.id}>
                          {profile.labelAr} — {profile.voice}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                      يُستخدم الصوت المختار للسرد فقط؛ نصوص القرآن والحديث والمصادر
                      المقفلة لا يعاد تأليفها أو تغييرها.
                    </p>
                  </div>

                  <div className="rounded-xl border p-3" style={{ borderColor: "var(--s-line)" }}>
                    <label className="block text-sm font-bold" style={{ color: "var(--s-ink)" }} htmlFor="human-audio">
                      صوت بشري اختياري
                    </label>
                    <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                      ارفع تسجيلًا بشريًا حقيقيًا لقراءة النص (MP3/M4A/WAV/OGG/WebM،
                      حتى 15 MB). من دون تسجيل، سيستخدم العامل صوتًا عربيًا
                      إلكترونيًا طبيعيًا — وليس صوت إنسان.
                    </p>
                    <input
                      id="human-audio"
                      type="file"
                      accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/ogg,audio/webm"
                      onChange={event => chooseAudio(event.target.files?.[0] ?? null)}
                      className="mt-2 block w-full text-xs file:ml-2 file:rounded-lg file:border file:border-brand-gold/20 file:bg-brand-gold/10 file:px-3 file:py-1.5 file:text-brand-gold"
                    />
                    {audioFile && (
                      <p className="mt-1 text-[11px]" style={{ color: "var(--s-good)" }}>
                        التسجيل المختار: {audioFile.name}
                        {uploadedAudioUrl ? " — تم رفعه" : ""}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div
                  className="rounded-xl border px-3 py-3 text-[13px] leading-6"
                  style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)", color: "var(--s-ink-soft)" }}
                >
                  القرآن يستخدم التلاوة البشرية الموثقة المرتبطة بالآية من كتالوج
                  quran_audio، ولا يستخدم تحويل النص إلى كلام اصطناعي، ولا يمكن
                  استبدالها بتسجيل خارجي.
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => goTo("look")}>
                  السابق: القالب
                </Button>
                <Button variant="primary" onClick={() => goTo("scene")}>
                  التالي: المشهد المحفوظ
                </Button>
              </div>
            </section>
          )}

          {step === "scene" && (
            <section aria-label="المشهد المحفوظ" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                  المشهد المحفوظ
                </h2>
                <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                  {visibleClips.length} لقطة معتمدة متاحة لهذا الجمهور
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <button
                  type="button"
                  aria-pressed={preferredClipId === ""}
                  onClick={() => setPreferredClipId("")}
                  className="rounded-xl border p-3 text-right transition"
                  style={{
                    borderColor: preferredClipId === "" ? "var(--s-accent)" : "var(--s-line)",
                    background: preferredClipId === "" ? "var(--s-accent-soft)" : "transparent",
                  }}
                >
                  <span className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                    اختيار تلقائي متوازن
                  </span>
                  <span className="mt-1 block text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                    يختار العامل اللقطة المناسبة للمحتوى من اللقطات المعتمدة.
                  </span>
                </button>
                {visibleClips.map(clip => {
                  const active = preferredClipId === clip.id;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPreferredClipId(clip.id)}
                      className="rounded-xl border p-3 text-right transition"
                      style={{
                        borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                        background: active ? "var(--s-accent-soft)" : "transparent",
                      }}
                    >
                      <span className="block text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                        {clip.title}
                      </span>
                      <span className="mt-1 block text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                        {clip.width >= clip.height ? "أفقي" : "عمودي"} · {clip.duration_seconds}ث ·{" "}
                        {clip.width}×{clip.height}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                تظهر المشاهد المعتمدة فقط. يتحقق العامل من الحقوق والجمهور والاتجاه
                قبل الاستخدام، وإن لم يصلح المشهد يُسجَّل السبب ولا يُستبدل بمشهد آخر
                بصمت.
              </p>

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => goTo("voice")}>
                  السابق: الصوت
                </Button>
                <Button variant="primary" onClick={() => goTo("send")}>
                  التالي: المراجعة والإرسال
                </Button>
              </div>
            </section>
          )}

          {step === "send" && (
            <section aria-label="المراجعة والإرسال" className="space-y-5">
              <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
                المراجعة والإرسال
              </h2>

              <dl className="grid gap-2 sm:grid-cols-2">
                {[
                  { label: "نوع الفيديو", value: selectedCategory.title },
                  {
                    label: category === "quran" ? "الآية" : "المصدر",
                    value:
                      category === "quran"
                        ? quranSelection
                          ? `${quranAyahLabel(quranSelection)}${title ? ` — ${title}` : ""}`
                          : "لم تُختَر آية بعد"
                        : title || "لم يُختَر مصدر بعد",
                  },
                  { label: "العنوان", value: title || "—" },
                  { label: "الوصف", value: description || "—" },
                  {
                    label: "المقاس",
                    value: format === "vertical" ? "9:16 — 1080×1920" : "16:9 — 1920×1080",
                  },
                  {
                    label: "القالب",
                    value: selectedTemplate
                      ? `${selectedTemplate.title} — v${selectedTemplate.version}`
                      : "اختيار تلقائي حسب المحتوى",
                  },
                  { label: "الجمهور", value: selectedAudience === "kids" ? "أطفال" : "عام" },
                  {
                    label: "الشكل",
                    value:
                      lookEnabled && Object.keys(lookTuning).length
                        ? `مخصص — ${Object.keys(lookTuning).length} ضبطًا`
                        : "شكل القالب كما هو",
                  },
                  {
                    label: "الافتتاحية",
                    value:
                      hookStyle === "balanced"
                        ? "متوازن"
                        : hookStyle === "question"
                          ? "سؤال"
                          : hookStyle === "reflection"
                            ? "تأمل"
                            : "خطوة عملية",
                  },
                  {
                    label: "الصوت",
                    value:
                      category === "quran"
                        ? "تلاوة بشرية موثقة من المصحف"
                        : audioFile
                          ? `تسجيل بشري — ${audioFile.name}`
                          : (voiceOptions.find(profile => profile.id === voiceProfile)?.labelAr ??
                            "صوت إلكتروني"),
                  },
                  {
                    label: "المشهد",
                    value: selectedClip ? selectedClip.title : "اختيار تلقائي متوازن",
                  },
                ].map(row => (
                  <div
                    key={row.label}
                    className="flex items-start justify-between gap-3 rounded-xl border px-3 py-2"
                    style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)" }}
                  >
                    <dt className="shrink-0 text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                      {row.label}
                    </dt>
                    <dd className="min-w-0 text-left text-[12px] font-semibold" style={{ color: "var(--s-ink)" }}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>

              {warning && (
                <div
                  role="status"
                  className="rounded-lg border px-3 py-2.5 text-sm"
                  style={{ borderColor: "var(--s-warn)", background: "var(--s-warn-bg)", color: "var(--s-warn)" }}
                >
                  {warning}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={() => void createRequest()}
                  disabled={loading || sourceLoading || sourcesLoading}
                >
                  {loading ? "جارٍ رفع التسجيل وإنشاء الطلب…" : "إرسال إلى طابور التوليد"}
                </Button>
                <Button variant="outline" onClick={() => goTo("story")}>
                  تعديل السيناريو
                </Button>
                <Link
                  href="/admin/social"
                  className="inline-flex items-center justify-center rounded-xl border px-4 py-2 text-sm"
                  style={{ borderColor: "var(--s-line-strong)", color: "var(--s-accent-strong)" }}
                >
                  مركز النشر الاجتماعي
                </Link>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{ borderColor: "var(--s-good)", background: "var(--s-good-bg)" }}
              >
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h3 className="text-sm font-bold" style={{ color: "var(--s-good)" }}>
                      دفعة اليوم المضبوطة — {DAILY_SHORT_VIDEO_CAP} فيديوهات كحد أقصى
                    </h3>
                    <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                      ينشئ فيديو قرآن واحدًا ومصدرين موثقين من الأنواع المتاحة، ثم
                      يترك التوزيع والنشر المجدول للعامل. راجع الطابور قبل أي محاولة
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

              <div className="flex justify-start">
                <Button variant="ghost" onClick={() => goTo("scene")}>
                  السابق: المشهد
                </Button>
              </div>
            </section>
          )}
        </div>

        <SavedVideosPanel onReuse={reuseSavedVideo} refreshKey={libraryRefresh} />

        <details
          className="rounded-2xl border px-4 py-3"
          style={{ ...panelStyle, background: "transparent" }}
        >
          <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-bold" style={{ color: "var(--s-accent-strong)" }}>
              خطة الإنتاج والنشر — 14 يومًا
            </span>
            <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
              {publishSlots === null ? "—" : publishSlots.length} مواعيد يومية · {MIX_LABELS.length} أنواع في الدورة
            </span>
          </summary>
          <div className="mt-3 space-y-3">
            <p className="max-w-2xl text-[12px] leading-6" style={{ color: "var(--s-ink-soft)" }}>
              ثلاث فيديوهات قصيرة يوميًا فقط؛ الفيديو الرأسي المعتمد يعاد استخدامه
              على YouTube Shorts وFacebook Reels بدل توليد نسختين. لا ينشر الفيديو
              فور اكتمال الرندر، بل ينتظر أقرب موعد شاغر بتوقيت القاهرة.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(publishSlots ?? PUBLISH_SLOTS).map((slot, index) => (
                <div
                  key={slot}
                  className="rounded-xl border px-3 py-2"
                  style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)" }}
                >
                  <span className="block text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                    الموعد {index + 1} — القاهرة
                  </span>
                  <strong className="mt-0.5 block text-base" style={{ color: "var(--s-accent-strong)" }}>
                    {slot}
                  </strong>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label="توزيع أنواع الفيديوهات على دورة 14 فيديو">
              {MIX_LABELS.map(label => (
                <span
                  key={label}
                  className="rounded-full border px-2.5 py-0.5 text-[11px]"
                  style={{ borderColor: "var(--s-line)", color: "var(--s-ink-soft)" }}
                >
                  {label}
                </span>
              ))}
            </div>
            <p className="text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
              المنصات المفعلة حاليًا: YouTube وFacebook فقط. Instagram وTikTok غير
              مضافتين حتى تتوفر صلاحيات OAuth ومحولات نشر واختبارات خاصة بكل منصة.
              الموعد والحصة قابلان للمراجعة بعد 7 و14 يومًا من بيانات المشاهدة الفعلية.
            </p>
          </div>
        </details>


        <section
          className="rounded-2xl border px-4 py-4"
          style={{ ...panelStyle, background: "transparent" }}
          aria-label="ضمانات المسار"
        >
          <h2 className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
            ضمانات المسار
          </h2>
          <ul className="mt-2 list-disc space-y-1 pr-5 text-[12px] leading-6" style={{ color: "var(--s-ink-soft)" }}>
            <li>
              مصادر القرآن والحديث والدعاء والقصص تُعاد قراءتها من قاعدة البيانات عند
              الطلب وعند الرندر؛ أي اختلاف في النص يوقف الفيديو.
            </li>
            <li>
              يُفحص ملف الفيديو للتأكد من وجود صورة وصوت، ودقة الأبعاد، وترميز MP4،
              ومستوى صوت غير صامت قبل تسجيل النجاح.
            </li>
            <li>
              التسجيل الذي ترفعه يُستخدم كما هو بعد فحصه تقنيًا؛ جودة الإلقاء ومطابقة
              الصوت للنص تحتاج مراجعة بشرية قبل النشر.
            </li>
            <li>
              لا يمكن ضمان عدد المشاهدات أو الانتشار؛ تُستخدم أبعاد Shorts/Reels ولقطات
              نصية متحركة، وتظل مراجعة العنوان والصورة المصغرة والنشر ضرورية.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
