"use client";

import { t } from "@/lib/i18n/messages";
import { DeedTree, getTreeTheme } from "./deed-tree-scene";
import { renderExtraSheet } from "./coloring-extra-sheets";
import { RoomScene, getRoomTheme } from "./room-scene";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { GameToast, GardenBackdrop, KidsGameHeader, KidsGameHud, KidsGameStage, KidsProgress, KidCharacter, MosqueBackdrop, StarToken, formatGameNumber } from "@/features/kids/components/games/kids-game-kit";
import { getGoodDeedsRules } from "@/lib/games/good-deeds";
import { getMosqueCleanupRules } from "@/lib/games/mosque-cleanup";
import { getZikrColoringRules, getZikrColoringSheetIndex } from "@/lib/games/zikr-coloring";
import { getKidsLevelMeta, KIDS_LEVEL_COUNT } from "@/lib/games/kids-level-system";
import { getLevelPressure } from "@/lib/games/level-pressure";
import { LevelRetryCard } from "@/features/kids/components/games/level-retry-card";
import { ScarcityMeter } from "@/features/kids/components/games/scarcity-meter";
import { accumulateGameLevel, createGameRunTotals } from "@/lib/games/run-stats";
import { seededShuffle } from "@/lib/games/gameplay-helpers";
import { KidsGameWorld } from "@/features/kids/components/games/kids-game-visuals";

type Props = { difficulty: GameDifficulty; restartToken: number; paused: boolean; onHud: (hud: WorldHud) => void; onResult: (result: WorldHud) => void; onSound: (event: GameSoundEvent) => void };

const levelLabel = (n: number, en = false) => en ? "Level " + (n + 1) + "/" + KIDS_LEVEL_COUNT : "المستوى " + formatGameNumber(n + 1, en ? "en" : "ar") + "/" + formatGameNumber(KIDS_LEVEL_COUNT, en ? "en" : "ar");
const difficultyLabel = (d: GameDifficulty, en: boolean) => en ? (d === "easy" ? "Easy" : d === "normal" ? "Normal" : "Advanced") : (d === "easy" ? "سهل" : d === "normal" ? "متوسط" : "متقدم");

type Deed = { id: string; title: string; titleEn: string; description: string; descriptionEn: string; icon: string; color: string };
const DEEDS: Deed[] = [
  { id: "share", title: "صندوق المشاركة", titleEn: "Sharing Chest", description: "اختر شيئًا داخل العالم وشاركه مع الشخصية الأخرى.", descriptionEn: "Choose an item in the world and share it with the other character.", icon: "🎁", color: "#f3c969" },
  { id: "welcome", title: "بوابة الترحيب", titleEn: "Welcome Gate", description: "رحّب بالضيف الافتراضي ثم افتح الباب.", descriptionEn: "Welcome the virtual guest, then open the door.", icon: "🤝", color: "#5fd1a6" },
  { id: "plant", title: "حديقة صغيرة", titleEn: "Little Garden", description: "اسقِ نبتة العالم الخيالي لتزهر.", descriptionEn: "Water the imaginary plant to help it bloom.", icon: "🌱", color: "#8ab6e2" },
  { id: "book", title: "رف المعرفة", titleEn: "Knowledge Shelf", description: "ضع الكتاب في الرف المناسب.", descriptionEn: "Place the book on the matching shelf.", icon: "📘", color: "#d7a7e8" },
  { id: "lantern", title: "فانوس الطريق", titleEn: "Path Lantern", description: "أشعل الفانوس ليضيء الطريق الهادئ.", descriptionEn: "Light the lantern to brighten the quiet path.", icon: "🏮", color: "#f3c969" },
  { id: "help", title: "المساعدة", titleEn: "Helping Hands", description: "ساعد الشخصية على حمل الصندوق داخل المشهد.", descriptionEn: "Help the character carry the box through the scene.", icon: "🧺", color: "#5fd1a6" },
  { id: "listen", title: "أذن الإصغاء", titleEn: "Listening Ears", description: "انتبه لاحتياج الشخصية واختر الوقت المناسب للمساعدة.", descriptionEn: "Notice what the character needs and choose a good time to help.", icon: "👂", color: "#9c86e8" },
  { id: "queue", title: "دورك الجميل", titleEn: "Taking Turns", description: "انتظر دورك داخل المشهد ثم اختر التصرف الهادئ.", descriptionEn: "Wait for your turn, then choose a calm action.", icon: "🧍", color: "#e28a5a" },
  { id: "clean", title: "مكان مرتب", titleEn: "Tidy Place", description: "اجمع الأدوات المتناثرة داخل الصندوق الصحيح.", descriptionEn: "Gather the scattered tools into the right box.", icon: "🧹", color: "#7ed6c1" },
  { id: "smile", title: "ابتسامة", titleEn: "A Friendly Smile", description: "اختر تحية لطيفة قبل بدء المهمة.", descriptionEn: "Choose a kind greeting before starting the task.", icon: "🙂", color: "#f3c969" },
  { id: "water", title: "مساعدة بالماء", titleEn: "A Cup of Water", description: "قدّم كوب الماء إلى الشخصية الافتراضية.", descriptionEn: "Offer a cup of water to the virtual character.", icon: "🥤", color: "#8ab6e2" },
  { id: "guide", title: "الدليل الصغير", titleEn: "Little Guide", description: "أرشد الشخصية إلى المكان الصحيح عبر المسار.", descriptionEn: "Guide the character to the correct place along the path.", icon: "🧭", color: "#5fd1a6" },
];
function deedTitle(id: string, en: boolean) {
  const deed = DEEDS.find(item => item.id === id);
  return deed ? (en ? deed.titleEn : deed.title) : (en ? "the scene" : "المشهد");
}

export function GoodDeedsGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: Props) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [done, setDone] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [actionSteps, setActionSteps] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-a-scene-and-complete-it"));

  // The chain is the one thing on this screen that has to stay legible while a child
  // scrolls the deeds, and the shell aligns the stage by its bottom on a phone, which
  // puts the chain header above the viewport at 667 px of height. Sticking it under the
  // site header keeps the label and the order visible at any height, without asking the
  // shell to align by the top and cut the deed cards instead.
  const [stickyTop, setStickyTop] = useState(0);
  useEffect(() => {
    const measure = () => {
      const header = document.querySelector("header");
      setStickyTop(header instanceof HTMLElement ? Math.round(header.getBoundingClientRect().height) : 0);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);

  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);
  const rules = getGoodDeedsRules(difficulty, levelIndex);
  const meta = getKidsLevelMeta("good-deeds", difficulty, levelIndex);
  const deeds = useMemo(() => seededShuffle(DEEDS, "deeds:" + meta.seed).slice(0, Math.min(DEEDS.length, rules.sceneCount)), [meta.seed, rules.sceneCount]);
  const complete = done.length === deeds.length;
  const score = done.length * rules.rewardPerScene;

  useEffect(() => { setDone([]); setActive(null); setActionSteps({}); setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr); levelResetPendingRef.current = true; advancingRef.current = false; }, [difficulty, levelIndex, meta.subtitleAr, meta.subtitleEn, restartToken]);
  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-a-scene-and-complete-it")); }, [isEnglish]);

  useEffect(() => {
    const levelHud: WorldHud = { score: complete ? score + rules.completionBonus : score, collectibles: done.length, distance: 0, combo: done.length, level: levelIndex + 1, completed: complete && levelIndex === KIDS_LEVEL_COUNT - 1 };
    onHud(levelHud);
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || advancingRef.current) return;
    advancingRef.current = true;
    const levelTotals = { score: levelHud.score, collectibles: levelHud.collectibles, combo: levelHud.combo };
    if (levelIndex + 1 < KIDS_LEVEL_COUNT) {
      runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, levelTotals);
      setFeedback(isEnglishRef.current ? "Level " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + " complete. New scenes are ready." : "اكتمل المستوى " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + ". مشاهد جديدة في الطريق.");
      onSound("success");
      scheduleTimeout(() => setLevelIndex(value => value + 1), 650);
    } else {
      const totals = accumulateGameLevel(runTotalsRef.current, levelTotals);
      runTotalsRef.current = totals;
      const finalHud: WorldHud = { ...levelHud, score: totals.score, collectibles: totals.collectibles, combo: totals.bestCombo, completed: true };
      onHud(finalHud);
      setFeedback(isEnglishRef.current ? "You completed every Good Deeds level." : "أكملت جميع مستويات أعمال الخير.");
      onSound("success");
      onResult(finalHud);
    }
  }, [complete, done.length, levelIndex, onHud, onResult, onSound, rules.completionBonus, scheduleTimeout, score]);

  // The chain: deeds open one at a time, in the level's order. A child builds a
  // sequence rather than ticking a list, and nothing can still be lost.
  const chainIndex = done.length;
  const finish = (id: string) => {
    if (paused || !active || done.includes(id)) return;
    if (deeds[chainIndex]?.id !== id) return;
    const currentStep = actionSteps[id] ?? 0;
    if (currentStep < 2) {
      setActionSteps(value => ({ ...value, [id]: currentStep + 1 }));
      onSound("move");
      setFeedback(isEnglish ? "Step " + (currentStep + 2) + " of 3 in " + deedTitle(id, true) + "." : "خطوة " + (currentStep + 2) + " من 3 في " + deedTitle(id, false) + ".");
      return;
    }
    setDone(value => [...value, id]);
    setActive(null);
    setActionSteps(value => ({ ...value, [id]: 0 }));
    onSound("collect");
    setFeedback(isEnglish ? deedTitle(id, true) + " completed." : "اكتملت " + deedTitle(id, false) + ".");
  };

  return (
    <KidsGameStage theme="garden" ariaLabel={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.good-deeds")}><KidsGameWorld gameId="good-deeds" />
      <KidsGameHeader eyebrow="GOOD DEEDS" title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.good-deeds-adventure")} description={isEnglish ? meta.subtitleEn : meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={(done.length / Math.max(1, deeds.length)) * 100} label={levelLabel(levelIndex, isEnglish)} /></div>} />
      <div className="px-4 sm:px-6"><KidsGameHud items={[
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.score"), value: complete ? score + rules.completionBonus : score, tone: "text-brand-gold" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.scenes"), value: isEnglish ? done.length + "/" + deeds.length : formatGameNumber(done.length, isEnglish ? "en" : "ar") + "/" + formatGameNumber(deeds.length, isEnglish ? "en" : "ar"), tone: "text-brand-emerald" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.streak"), value: done.length, tone: "text-violet-200" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.level"), value: levelIndex + 1, tone: "text-amber-200" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.difficulty"), value: difficultyLabel(difficulty, isEnglish), tone: "text-sky-200" },
      ]} /></div>
      <div className="mx-4 mt-4 rounded-2xl border border-white/10 bg-[#09272b]/95 px-3 py-3 backdrop-blur-md sm:mx-6" style={{ position: "sticky", top: stickyTop, zIndex: 30 }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-black tracking-[0.14em] text-brand-gold/85">{isEnglish ? "TODAY'S CHAIN" : "سلسلة اليوم"}</p>
          <p className="text-[11px] text-brand-cream/45">{isEnglish ? "Each deed opens the next" : "كل عمل يفتح ما بعده"}</p>
        </div>
        <ol className="mt-2 flex items-center gap-1" aria-label={isEnglish ? "The chain of deeds, in order" : "سلسلة الأعمال بالترتيب"}>
          {deeds.map((deed, index) => {
            const step = index < done.length ? "done" : index === done.length ? "next" : "locked";
            return (
              <li key={deed.id} className="flex min-w-0 flex-1 items-center gap-1">
                <span className={"grid h-9 w-9 shrink-0 place-items-center rounded-full border text-base transition " + (step === "done" ? "border-brand-emerald/50 bg-brand-emerald/20 text-brand-emerald" : step === "next" ? "border-brand-gold/70 bg-brand-gold/15 text-brand-gold" : "border-white/10 bg-white/[0.03] text-brand-cream/25")}>
                  {step === "done" ? "✓" : deed.icon}
                </span>
                {index < deeds.length - 1 && <span className={"h-[2px] flex-1 rounded-full transition " + (index < done.length ? "bg-brand-emerald/45" : "bg-white/10")} />}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="relative mx-4 mt-3 min-h-[500px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#09272b] sm:mx-6">
        <GardenBackdrop /><MosqueBackdrop compact /><DeedTree theme={getTreeTheme(levelIndex)} done={done.length} total={deeds.length} complete={complete} />
        <div className="relative z-20 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-6">
          {deeds.map((deed, index) => {
            const doneAlready = done.includes(deed.id), isActive = active === deed.id;
            const locked = index > done.length;
            return <div key={deed.id} className={["rounded-[1.7rem] border p-4 transition", doneAlready ? "border-brand-emerald/30 bg-brand-emerald/10 opacity-65" : locked ? "border-white/[0.06] bg-black/10 opacity-45" : isActive ? "border-brand-gold/60 bg-brand-gold/10 -translate-y-1" : "border-white/10 bg-black/20 hover:border-brand-cream/20"].join(" ")}>
              <button type="button" disabled={paused || doneAlready || locked} onClick={() => setActive(isActive ? null : deed.id)} className={"w-full " + (isEnglish ? "text-left" : "text-right")}>
                <div className="flex items-start justify-between gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl border text-2xl" style={{ borderColor: deed.color + "55", background: deed.color + "15" }}>{doneAlready ? "✓" : deed.icon}</span><span className="text-sm text-brand-cream/60">{locked ? (isEnglish ? "Opens after the step before" : "يفتح بعد ما قبله") : isEnglish ? "Scene " + (index + 1) : "مشهد " + formatGameNumber(index + 1, isEnglish ? "en" : "ar")}</span></div>
                <h4 className="mt-4 text-lg font-black text-brand-cream">{isEnglish ? deed.titleEn : deed.title}</h4><p className="mt-2 text-sm leading-7 text-brand-cream/60">{isEnglish ? deed.descriptionEn : deed.description}</p>
              </button>
              {isActive && !doneAlready && <div className="mt-4 rounded-2xl border border-brand-gold/15 bg-brand-gold/[0.05] p-3">
  <div className="flex items-center gap-3"><KidCharacter variant="helper" state="help" size={58} /><p className="text-xs leading-6 text-brand-cream/55">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.complete-three-small-steps-to-build-the-ha")}</p></div>
  <div className="mt-3 grid grid-cols-3 gap-2">
    {[1,2,3].map(step => <div key={step} className={"h-2 rounded-full " + (step <= (actionSteps[deed.id] ?? 0) ? "bg-brand-emerald" : "bg-white/10")} />)}
  </div>
  <button type="button" onClick={() => finish(deed.id)} disabled={paused} className="mt-3 w-full rounded-xl bg-brand-gold px-4 py-3 text-sm font-black text-[#241c08] disabled:opacity-40">{(actionSteps[deed.id] ?? 0) < 2 ? (isEnglish ? "Complete step " + ((actionSteps[deed.id] ?? 0) + 1) : "تنفيذ الخطوة " + formatGameNumber((actionSteps[deed.id] ?? 0) + 1, isEnglish ? "en" : "ar")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.complete-scene"))}</button>
</div>}
            </div>;
          })}
        </div>
      </div>
      <GameToast tone={complete && levelIndex === KIDS_LEVEL_COUNT - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

type CleanupItem = { id: string; name: string; nameEn: string; icon: string; target: "books" | "lights" | "soft" | "green" };
type CleanupZone = { id: CleanupItem["target"]; title: string; titleEn: string; icon: string };

const CLEANUP_ITEMS: CleanupItem[] = [
  { id: "book1", name: "كتاب", nameEn: "Book", icon: "📘", target: "books" }, { id: "book2", name: "دفتر", nameEn: "Notebook", icon: "📓", target: "books" },
  { id: "book3", name: "قصة", nameEn: "Storybook", icon: "📗", target: "books" }, { id: "book4", name: "مصحف تعليمي", nameEn: "Quran learning book", icon: "📕", target: "books" },
  { id: "lamp1", name: "مصباح", nameEn: "Lamp", icon: "🪔", target: "lights" }, { id: "lamp2", name: "فانوس", nameEn: "Lantern", icon: "🏮", target: "lights" },
  { id: "lamp3", name: "ضوء", nameEn: "Light", icon: "💡", target: "lights" }, { id: "lamp4", name: "مصباح صغير", nameEn: "Small lamp", icon: "🔆", target: "lights" },
  { id: "pillow", name: "وسادة", nameEn: "Pillow", icon: "🟣", target: "soft" }, { id: "ball", name: "كرة", nameEn: "Ball", icon: "⚽", target: "soft" },
  { id: "toy", name: "لعبة", nameEn: "Toy", icon: "🧸", target: "soft" }, { id: "mat", name: "حصيرة", nameEn: "Mat", icon: "🟩", target: "soft" },
  { id: "plant", name: "نبتة", nameEn: "Plant", icon: "🌿", target: "green" }, { id: "plant2", name: "شتلة", nameEn: "Seedling", icon: "🌱", target: "green" },
  { id: "flower", name: "زهرة", nameEn: "Flower", icon: "🌷", target: "green" }, { id: "tree", name: "غصن", nameEn: "Branch", icon: "🌳", target: "green" },
];
const CLEANUP_ZONES: CleanupZone[] = [
  { id: "books", title: "رف الكتب", titleEn: "Book shelf", icon: "📚" }, { id: "lights", title: "ركن الإضاءة", titleEn: "Lighting corner", icon: "💡" },
  { id: "soft", title: "سلة اللعب الهادئ", titleEn: "Quiet play basket", icon: "🧺" }, { id: "green", title: "ركن النباتات", titleEn: "Plant corner", icon: "🌿" },
];

export function MosqueCleanupGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: Props) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [selected, setSelected] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Record<string, string>>({});
  const [mistakes, setMistakes] = useState(0);
  const [levelFailed, setLevelFailed] = useState(false);
  // The clock carries the level it belongs to, so a new level cannot inherit a
  // spent clock and fail on its first frame.
  const [clock, setClock] = useState<{ level: number; left: number }>({ level: -1, left: 0 });
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-an-item-then-select-its-matching-zo"));
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);

  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);
  const rules = getMosqueCleanupRules(difficulty, levelIndex);
  const pressure = getLevelPressure("mosque-cleanup", difficulty, levelIndex);
  const meta = getKidsLevelMeta("mosque-cleanup", difficulty, levelIndex);
  // The room fills with more to sort as the levels climb, and there is less time
  // to sort it. Both come from the same curve, so level 30 is a different job.
  const itemCount = Math.max(3, Math.min(CLEANUP_ITEMS.length, pressure.goal ?? rules.itemCount));
  const levelSeconds = Math.max(20, Math.round(pressure.allowance ?? 60));
  const secondsLeft = clock.level === levelIndex ? clock.left : levelSeconds;
  const items = useMemo(() => seededShuffle(CLEANUP_ITEMS, "cleanup:" + meta.seed).slice(0, itemCount), [meta.seed, itemCount]);
  const complete = Object.keys(placed).length === items.length;
  const score = Math.max(0, Object.keys(placed).length * 170 - mistakes * rules.mistakePenalty);

  useEffect(() => { setSelected(null); setPlaced({}); setMistakes(0); setLevelFailed(false); setClock({ level: levelIndex, left: levelSeconds }); setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr); levelResetPendingRef.current = true; advancingRef.current = false; }, [difficulty, levelIndex, levelSeconds, meta.subtitleAr, meta.subtitleEn, restartToken]);

  // The room fills while the child sorts: the level's clock is the level.
  useEffect(() => {
    if (paused || complete || levelFailed) return;
    const timer = window.setInterval(() => {
      setClock(current => ({
        level: levelIndex,
        left: Math.max(0, (current.level === levelIndex ? current.left : levelSeconds) - 1),
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [complete, levelFailed, levelIndex, levelSeconds, paused]);

  useEffect(() => {
    if (clock.level !== levelIndex || clock.left > 0) return;
    if (paused || complete || levelFailed) return;
    setLevelFailed(true);
    onSound("miss");
    setFeedback(isEnglish
      ? "The room is full again. Nothing you sorted is lost: start this room over and finish it faster."
      : "امتلأت الغرفة من جديد. لم يضع ما رتبته: ابدأ هذه الغرفة من أولها وأنهها أسرع.");
  }, [clock, complete, isEnglish, levelFailed, levelIndex, onSound, paused]);

  const retryLevel = () => {
    setSelected(null);
    setPlaced({});
    setMistakes(0);
    setLevelFailed(false);
    setClock({ level: levelIndex, left: levelSeconds });
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    onSound("move");
  };
  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-an-item-then-select-its-matching-zo")); }, [isEnglish]);

  useEffect(() => {
    const levelHud: WorldHud = { score: complete ? score + rules.completionBonus : score, collectibles: Object.keys(placed).length, distance: 0, combo: Math.max(0, Object.keys(placed).length - mistakes), level: levelIndex + 1, completed: complete && levelIndex === KIDS_LEVEL_COUNT - 1 };
    onHud(levelHud);
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || advancingRef.current) return;
    advancingRef.current = true;
    onSound("success");
    const levelTotals = { score: levelHud.score, collectibles: levelHud.collectibles, combo: levelHud.combo };
    if (levelIndex + 1 < KIDS_LEVEL_COUNT) {
      runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, levelTotals);
      setFeedback(isEnglishRef.current ? "Level " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + " complete. A new item layout is ready." : "اكتمل المستوى " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + ". توزيع جديد للعناصر جاهز.");
      scheduleTimeout(() => setLevelIndex(value => value + 1), 650);
    } else {
      const totals = accumulateGameLevel(runTotalsRef.current, levelTotals);
      runTotalsRef.current = totals;
      const finalHud: WorldHud = { ...levelHud, score: totals.score, collectibles: totals.collectibles, combo: totals.bestCombo, completed: true };
      onHud(finalHud);
      setFeedback(isEnglishRef.current ? "You completed every organizing level." : "أكملت جميع مستويات ترتيب المكان.");
      onResult(finalHud);
    }
  }, [complete, levelIndex, mistakes, onHud, onResult, onSound, placed, rules.completionBonus, scheduleTimeout, score]);

  const place = (zone: CleanupZone) => {
    if (paused || levelFailed || !selected || placed[selected]) return;
    const item = items.find(value => value.id === selected);
    if (!item) return;
    if (item.target !== zone.id) { setMistakes(value => value + 1); onSound("miss"); setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.this-item-belongs-in-a-different-area")); return; }
    setPlaced(value => ({ ...value, [selected]: zone.id }));
    setSelected(null);
    onSound("collect");
    setFeedback((isEnglish ? item.nameEn : item.name) + (t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.is-in-the-right-place")));
  };

  const remaining = items.filter(item => !placed[item.id]);

  return (
    <KidsGameStage theme="mosque" ariaLabel={isEnglish ? "Organize the Place" : t("ar", "features.kids.components.games.kids-values-coloring.organize-the-place")}><KidsGameWorld gameId="mosque-cleanup" />
      <KidsGameHeader eyebrow="MOSQUE CLEANUP" title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.organize-the-place")} description={isEnglish ? meta.subtitleEn : meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={(Object.keys(placed).length / Math.max(1, items.length)) * 100} label={levelLabel(levelIndex, isEnglish)} /></div>} />
      <div className="px-4 sm:px-6"><KidsGameHud items={[
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.score"), value: score, tone: "text-brand-gold" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.sorted"), value: formatGameNumber(Object.keys(placed).length, isEnglish ? "en" : "ar") + "/" + formatGameNumber(items.length, isEnglish ? "en" : "ar"), tone: "text-brand-emerald" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.mistakes"), value: mistakes, tone: "text-rose-100" },
        { label: isEnglish ? "Time left" : "الوقت المتبقي", value: secondsLeft, tone: secondsLeft <= 10 ? "text-rose-200" : "text-violet-200" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.level"), value: levelIndex + 1, tone: "text-sky-200" },
      ]} /></div>
      {levelFailed && (
        <LevelRetryCard
          title={isEnglish ? "The room filled up" : "امتلأت الغرفة"}
          message={isEnglish
            ? "Sorting takes a little longer than the room allows. Try this room again and start with the items you know."
            : "الترتيب أخذ وقتًا أطول مما تسمح به الغرفة. جرّب هذه الغرفة مرة أخرى وابدأ بالعناصر التي تعرفها."}
          spent={isEnglish ? "Sorted: " + Object.keys(placed).length + " of " + items.length + " in " + levelSeconds + " seconds" : "رتبت: " + formatGameNumber(Object.keys(placed).length, isEnglish ? "en" : "ar") + " من " + formatGameNumber(items.length, isEnglish ? "en" : "ar") + " في " + formatGameNumber(levelSeconds, isEnglish ? "en" : "ar") + " ثانية"}
          retryLabel={isEnglish ? "Sort this room again" : "رتّب هذه الغرفة مرة أخرى"}
          onRetry={retryLevel}
          paused={paused}
        />
      )}
      <div className="mt-3 px-4 sm:px-6"><ScarcityMeter kind="clock" total={levelSeconds} remaining={Math.max(0, secondsLeft)} label={isEnglish ? "The room fills in" : "تمتلئ الغرفة بعد"}  isEnglish={isEnglish} /></div>
      <div className="mx-4 mt-4 grid gap-4 sm:mx-6 lg:grid-cols-[1fr_.9fr]">
        <div className="relative min-h-[420px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#092027] p-4 sm:p-5"><RoomScene theme={getRoomTheme(levelIndex)} total={items.length} placed={Object.keys(placed).length} /><div className="relative z-10"><div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-black tracking-[0.18em] text-[#6a4a12]">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.items")}</p><p className="mt-1 text-sm font-bold text-[#3a2a12]">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-an-item-then-choose-its-area")}</p></div><KidCharacter variant="helper" state="help" size={66} /></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {remaining.map(item => <button key={item.id} type="button" draggable={!paused} onDragStart={() => setSelected(item.id)} onClick={() => setSelected(item.id)} disabled={paused || levelFailed} className={["min-h-28 rounded-2xl border p-3 text-center transition", selected === item.id ? "border-brand-gold bg-[#fff3c4]/95 -translate-y-1 text-[#3a2a12]" : "border-black/20 bg-[#fffaf0]/90 text-[#3a2a12] shadow-[0_4px_0_rgba(0,0,0,.2)] hover:border-brand-gold"].join(" ")}><div className="text-3xl">{item.icon}</div><p className="mt-2 text-xs font-bold text-[#3a2a12]">{isEnglish ? item.nameEn : item.name}</p></button>)}
        </div></div></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {CLEANUP_ZONES.map(zone => <button key={zone.id} type="button" onDrop={(event) => { event.preventDefault(); place(zone); }} onDragOver={(event) => event.preventDefault()} onClick={() => place(zone)} disabled={paused || levelFailed || !selected} className={"group min-h-28 rounded-[1.7rem] border border-white/10 bg-black/20 p-4 " + (isEnglish ? "text-left" : "text-right") + " transition hover:border-brand-gold/40 disabled:opacity-50"}><div className="flex items-center justify-between"><div className="grid h-12 w-12 place-items-center rounded-2xl border border-brand-gold/15 bg-brand-gold/5 text-2xl">{zone.icon}</div><span className="text-xs text-brand-cream/40">{items.filter(item => placed[item.id] === zone.id).length} {t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.items")}</span></div><h4 className="mt-3 font-black text-brand-cream">{isEnglish ? zone.titleEn : zone.title}</h4><p className="mt-1 text-xs text-brand-cream/45">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.tap-or-drag-an-item-to-this-area")}</p></button>)}
        </div>
      </div>
      <GameToast tone={complete && levelIndex === KIDS_LEVEL_COUNT - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

type ColoringSheet = { id: string; title: string; titleEn: string; subtitle: string; subtitleEn: string };
const COLORING_SHEETS: ColoringSheet[] = [
  { id: "mosque-garden", title: "حديقة المسجد", titleEn: "Mosque Garden", subtitle: "قبة ونباتات وسماء هادئة", subtitleEn: "A peaceful dome, plants, and sky." },
  { id: "crescent-night", title: "ليلة الهلال", titleEn: "Crescent Night", subtitle: "هلال ونجوم وبيوت صغيرة", subtitleEn: "A crescent moon, stars, and little houses." },
  { id: "geometry", title: "نجمة ذِكر", titleEn: "ZIKR Star", subtitle: "نقش هندسي مفتوح للتلوين", subtitleEn: "A geometric pattern ready for your colors." },
  { id: "lantern-street", title: "شارع الفوانيس", titleEn: "Lantern Street", subtitle: "بوابة وفوانيس تضيء طريقًا هادئًا", subtitleEn: "A gateway and lanterns along a quiet path." },
  { id: "kite-meadow", title: "مرج الطائرات الورقية", titleEn: "Kite Meadow", subtitle: "سماء واسعة وطائرات ملونة وزهور", subtitleEn: "An open sky with kites and flowers." },
  { id: "starry-village", title: "قرية النجوم", titleEn: "Starry Village", subtitle: "بيوت صغيرة ونجوم وهلال لطيف", subtitleEn: "Little houses, stars, and a friendly crescent." },
  { id: "clay-fish", title: "السمكة", titleEn: "The Fish", subtitle: "سمكة طينية في بحر هادئ", subtitleEn: "A clay fish in a calm sea." },
  { id: "clay-cat", title: "القطة", titleEn: "The Cat", subtitle: "قطة لطيفة جالسة", subtitleEn: "A friendly sitting cat." },
  { id: "clay-camp", title: "الخيمة", titleEn: "The Camp", subtitle: "خيمة تحت النجوم", subtitleEn: "A tent under the stars." },
  { id: "clay-owl", title: "البومة", titleEn: "The Owl", subtitle: "بومة حكيمة في الليل", subtitleEn: "A wise owl at night." },
];
const COLOR_PALETTE = ["#f3c969","#5fd1a6","#8ab6e2","#d7a7e8","#e28a5a","#f7f1df","#7ed6c1","#9c86e8","#ffb4a2","#c6e377"];

function coloringSvg(sheetId: string, fill: (index: number) => string, paint: (index: number) => void, isEnglish: boolean) {
  const paintable = (index: number) => ({
    onClick: () => paint(index),
    onKeyDown: (event: ReactKeyboardEvent<SVGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        paint(index);
      }
    },
    tabIndex: 0,
    role: "button" as const,
    "aria-label": (t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.color-region")) + (index + 1),
    className: "cursor-pointer focus-visible:stroke-white focus-visible:stroke-2",
  });
  const extra = renderExtraSheet(sheetId, { fill, paintable, isEnglish });
  if (extra) return extra;
  if (sheetId === "geometry") return <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.geometric-coloring-board")}><rect x="25" y="25" width="310" height="210" rx="28" fill="#0a202a" stroke="#f3c969" strokeWidth="4" />{Array.from({ length: 8 }, (_, i) => <path key={i} d={"M180 44 L" + (205 + Math.cos(i * Math.PI / 4) * 85) + " " + (130 + Math.sin(i * Math.PI / 4) * 85) + " L180 216 L" + (155 - Math.cos(i * Math.PI / 4) * 85) + " " + (130 - Math.sin(i * Math.PI / 4) * 85) + " Z"} fill={fill(i)} stroke="#f3c969" strokeWidth="2" {...paintable(i)} />)}<circle cx="180" cy="130" r="30" fill={fill(8)} stroke="#5fd1a6" strokeWidth="3" {...paintable(8)} /><circle cx="180" cy="130" r="14" fill={fill(9)} stroke="#8ab6e2" strokeWidth="2" {...paintable(9)} /></svg>;
  if (sheetId === "crescent-night") return <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.crescent-night-coloring-board")}><rect x="25" y="25" width="310" height="210" rx="28" fill="#0b1b33" stroke="#f3c969" strokeWidth="4" /><path d="M215 53c-38 8-62 39-62 71 0 35 24 61 57 61 27 0 49-17 59-41-10 8-21 11-32 11-29 0-49-18-49-45 0-21 12-42 27-57z" fill={fill(0)} stroke="#f3c969" strokeWidth="3" {...paintable(0)} />{Array.from({ length: 7 }, (_, i) => <circle key={i} cx={72 + (i * 39) % 220} cy={60 + ((i * 31) % 120)} r={7 + (i % 2) * 3} fill={fill(i + 1)} stroke="#f7f1df" strokeWidth="1.5" {...paintable(i + 1)} />)}<path d="M75 188c22-34 45-34 67 0M82 188c12-18 28-18 40 0" fill={fill(8)} stroke="#5fd1a6" strokeWidth="4" {...paintable(8)} /><circle cx="305" cy="55" r="8" fill={fill(9)} {...paintable(9)} /></svg>;
  if (sheetId === "lantern-street") return (
    <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.lantern-street-coloring-board")}>
      <rect x="25" y="25" width="310" height="210" rx="28" fill="#0b1e2c" stroke="#f3c969" strokeWidth="4" />
      <circle cx="287" cy="56" r="18" fill={fill(9)} stroke="#f7f1df" strokeWidth="2" {...paintable(9)} />
      <path d="M90 214V112A90 90 0 0 1 270 112V214Z" fill={fill(0)} stroke="#d7a7e8" strokeWidth="3" {...paintable(0)} />
      <path d="M130 214V139A50 50 0 0 1 230 139V214Z" fill={fill(1)} stroke="#f3c969" strokeWidth="3" {...paintable(1)} />
      <path d="M70 75H91V93H70Z" fill={fill(2)} stroke="#f3c969" strokeWidth="2" {...paintable(2)} />
      <path d="M62 93H99L94 121H67Z" fill={fill(3)} stroke="#f3c969" strokeWidth="2" {...paintable(3)} />
      <path d="M168 54H192V72H168Z" fill={fill(4)} stroke="#f3c969" strokeWidth="2" {...paintable(4)} />
      <path d="M158 72H202L196 103H164Z" fill={fill(5)} stroke="#f3c969" strokeWidth="2" {...paintable(5)} />
      <path d="M269 75H290V93H269Z" fill={fill(6)} stroke="#f3c969" strokeWidth="2" {...paintable(6)} />
      <path d="M261 93H298L293 121H266Z" fill={fill(7)} stroke="#f3c969" strokeWidth="2" {...paintable(7)} />
      <path d="M45 214Q61 190 77 214Q92 181 108 214Z" fill={fill(8)} stroke="#5fd1a6" strokeWidth="2" {...paintable(8)} />
      <path d="M252 214Q268 190 284 214Q299 181 315 214Z" fill={fill(8)} stroke="#5fd1a6" strokeWidth="2" {...paintable(8)} />
      <path d="M43 235H317" stroke="#8ab6e2" strokeWidth="5" />
    </svg>
  );
  if (sheetId === "kite-meadow") return (
    <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.kite-meadow-coloring-board")}>
      <rect x="25" y="25" width="310" height="210" rx="28" fill="#102b43" stroke="#8ab6e2" strokeWidth="4" />
      <path d="M49 76Q61 54 80 69Q93 44 113 66Q137 63 134 84H49Z" fill={fill(0)} stroke="#f7f1df" strokeWidth="2" {...paintable(0)} />
      <path d="M225 68Q238 47 256 62Q276 42 290 66Q315 64 312 86H225Z" fill={fill(1)} stroke="#f7f1df" strokeWidth="2" {...paintable(1)} />
      <path d="M110 91L140 119L110 147L80 119Z" fill={fill(2)} stroke="#f3c969" strokeWidth="3" {...paintable(2)} />
      <path d="M110 147Q125 159 110 169Q96 178 115 188" fill="none" stroke={fill(3)} strokeWidth="4" strokeLinecap="round" {...paintable(3)} />
      <path d="M242 104L269 130L242 156L215 130Z" fill={fill(4)} stroke="#d7a7e8" strokeWidth="3" {...paintable(4)} />
      <path d="M242 156Q255 167 242 178Q230 188 249 198" fill="none" stroke={fill(5)} strokeWidth="4" strokeLinecap="round" {...paintable(5)} />
      <path d="M27 197Q101 165 177 201T333 196V232H27Z" fill={fill(6)} stroke="#5fd1a6" strokeWidth="2" {...paintable(6)} />
      <path d="M61 216Q78 197 95 216Q111 198 128 216Z" fill={fill(7)} stroke="#5fd1a6" strokeWidth="2" {...paintable(7)} />
      <circle cx="166" cy="210" r="9" fill={fill(8)} stroke="#f3c969" strokeWidth="2" {...paintable(8)} />
      <circle cx="198" cy="212" r="9" fill={fill(9)} stroke="#f3c969" strokeWidth="2" {...paintable(9)} />
    </svg>
  );
  if (sheetId === "starry-village") return (
    <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.starry-village-coloring-board")}>
      <rect x="25" y="25" width="310" height="210" rx="28" fill="#171e3c" stroke="#f3c969" strokeWidth="4" />
      <path d="M45 158L88 111L131 158Z" fill={fill(0)} stroke="#f3c969" strokeWidth="2" {...paintable(0)} />
      <rect x="53" y="158" width="70" height="48" rx="4" fill={fill(1)} stroke="#8ab6e2" strokeWidth="2" {...paintable(1)} />
      <path d="M139 170L180 124L221 170Z" fill={fill(2)} stroke="#d7a7e8" strokeWidth="2" {...paintable(2)} />
      <rect x="149" y="170" width="62" height="36" rx="4" fill={fill(3)} stroke="#8ab6e2" strokeWidth="2" {...paintable(3)} />
      <path d="M226 160L267 116L308 160Z" fill={fill(4)} stroke="#5fd1a6" strokeWidth="2" {...paintable(4)} />
      <rect x="236" y="160" width="62" height="46" rx="4" fill={fill(5)} stroke="#8ab6e2" strokeWidth="2" {...paintable(5)} />
      <path d="M78 55L84 68L98 70L88 80L90 94L78 87L66 94L68 80L58 70L72 68Z" fill={fill(6)} stroke="#f7f1df" strokeWidth="1.5" {...paintable(6)} />
      <path d="M180 48L185 59L198 61L188 70L190 83L180 77L169 83L171 70L161 61L174 59Z" fill={fill(7)} stroke="#f7f1df" strokeWidth="1.5" {...paintable(7)} />
      <path d="M279 63L284 74L296 76L287 85L289 97L279 91L269 97L271 85L262 76L274 74Z" fill={fill(8)} stroke="#f7f1df" strokeWidth="1.5" {...paintable(8)} />
      <path d="M245 46A19 19 0 1 0 263 76A15 15 0 0 1 245 46Z" fill={fill(9)} stroke="#f3c969" strokeWidth="2" {...paintable(9)} />
    </svg>
  );
  return <svg viewBox="0 0 360 260" className="w-full" role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.mosque-garden-coloring-board")}><rect x="25" y="25" width="310" height="210" rx="28" fill="#0a222a" stroke="#f3c969" strokeWidth="4" /><path d="M180 56c-22 0-40 18-40 40v45h80V96c0-22-18-40-40-40z" fill={fill(0)} stroke="#f3c969" strokeWidth="3" {...paintable(0)} /><rect x="119" y="141" width="122" height="45" rx="8" fill={fill(1)} stroke="#5fd1a6" strokeWidth="3" {...paintable(1)} />{Array.from({ length: 6 }, (_, i) => <circle key={i} cx={76 + i * 41} cy="174" r="15" fill={fill(i + 2)} stroke="#5fd1a6" strokeWidth="2" {...paintable(i + 2)} />)}<path d="M70 210h220" stroke="#8ab6e2" strokeWidth="8" /><circle cx="53" cy="62" r="9" fill={fill(8)} stroke="#f3c969" strokeWidth="2" {...paintable(8)} /><circle cx="310" cy="75" r="9" fill={fill(9)} stroke="#d7a7e8" strokeWidth="2" {...paintable(9)} /></svg>;
}

export function ZikrColoringGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: Props) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [selectedColor, setSelectedColor] = useState(COLOR_PALETTE[0]);
  const [customColors, setCustomColors] = useState<string[]>([]);
  const [fills, setFills] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ fills: string[]; paintedRegions: number[] }>>([]);
  const [roundPaintedRegions, setRoundPaintedRegions] = useState<number[]>([]);
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-a-color-then-tap-a-part-of-the-pict"));
  const [saved, setSaved] = useState<Record<string, string[]>>({});
  const savedRef = useRef<Record<string, string[]>>({});
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);
  const rules = getZikrColoringRules(difficulty, levelIndex);
  const meta = getKidsLevelMeta("zikr-coloring", difficulty, levelIndex);
  const sheetIndex = getZikrColoringSheetIndex(difficulty, levelIndex, COLORING_SHEETS.length);
  const current = COLORING_SHEETS[sheetIndex];

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("zikr-coloring-gallery-v3") || "{}");
      if (stored && typeof stored === "object" && !Array.isArray(stored)) {
        const gallery: Record<string, string[]> = {};
        for (const [key, value] of Object.entries(stored)) {
          if (Array.isArray(value) && value.every(color => typeof color === "string")) gallery[key] = value;
        }
        savedRef.current = gallery;
        setSaved(gallery);
      }
    } catch {
      savedRef.current = {};
      setSaved({});
    }
  }, []);

  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);

  const storageKey = current.id + ":" + difficulty + ":" + levelIndex;
  const lastRestartRef = useRef(restartToken);
  useEffect(() => {
    const restarting = lastRestartRef.current !== restartToken && restartToken > 0;
    if (restarting) {
      lastRestartRef.current = restartToken;
      setCustomColors([]);
    }
    setFills(savedRef.current[storageKey] ?? []);
    setHistory([]);
    setRoundPaintedRegions([]);
    levelResetPendingRef.current = true;
    advancingRef.current = false;
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
  }, [meta.subtitleAr, meta.subtitleEn, restartToken, storageKey]);

  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-a-color-then-tap-a-part-of-the-pict")); }, [isEnglish]);

  const savedSyncInitializedRef = useRef(false);
  useEffect(() => {
    if (!savedSyncInitializedRef.current) {
      savedSyncInitializedRef.current = true;
      return;
    }
    savedRef.current = saved;
  }, [saved]);

  const paint = (index: number) => {
    if (paused || complete) return;
    setHistory(previous => [...previous.slice(-19), { fills, paintedRegions: roundPaintedRegions }]);
    const next = [...fills]; next[index] = selectedColor; setFills(next);
    const nextGallery = { ...saved, [storageKey]: next };
    setSaved(nextGallery);
    try { localStorage.setItem("zikr-coloring-gallery-v3", JSON.stringify(nextGallery)); } catch {}
    setRoundPaintedRegions(previous => previous.includes(index) ? previous : [...previous, index]);
    onSound("collect");
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.a-new-part-is-colored"));
  };

  const mixColor = () => {
    const base = selectedColor.replace("#", "");
    const gold = "f3c969";
    const rgb = (value: string) => parseInt(value, 16);
    const blend = (a: number, b: number) => Math.round((a + b) / 2).toString(16).padStart(2, "0");
    const mixed = "#" + blend(rgb(base.slice(0,2)), rgb(gold.slice(0,2))) + blend(rgb(base.slice(2,4)), rgb(gold.slice(2,4))) + blend(rgb(base.slice(4,6)), rgb(gold.slice(4,6)));
    setCustomColors(colors => colors.includes(mixed) ? colors : [...colors.slice(-3), mixed]);
    setSelectedColor(mixed);
    onSound("collect");
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.you-mixed-a-new-color-try-it-on-the-pictur"));
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setFills(last.fills);
    setRoundPaintedRegions(last.paintedRegions);
    setHistory(previous => previous.slice(0, -1));
    const nextGallery = { ...saved, [storageKey]: last.fills };
    setSaved(nextGallery);
    try { localStorage.setItem("zikr-coloring-gallery-v3", JSON.stringify(nextGallery)); } catch {}
    onSound("move");
  };

  const paintedThisLevel = roundPaintedRegions.length;
  const complete = paintedThisLevel >= rules.regionTarget;

  useEffect(() => {
    const levelHud: WorldHud = { score: paintedThisLevel * 115 + (complete ? rules.completionBonus : 0), collectibles: paintedThisLevel, distance: 0, combo: paintedThisLevel, level: levelIndex + 1, completed: complete && levelIndex === KIDS_LEVEL_COUNT - 1 };
    onHud(levelHud);
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || advancingRef.current) return;
    advancingRef.current = true;
    onSound("success");
    const levelTotals = { score: levelHud.score, collectibles: levelHud.collectibles, combo: levelHud.combo };
    if (levelIndex + 1 < KIDS_LEVEL_COUNT) {
      runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, levelTotals);
      setFeedback(isEnglishRef.current ? "Level " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + " complete. A new picture is ready." : "اكتمل المستوى " + (levelIndex + 1) + "/" + KIDS_LEVEL_COUNT + ". لوحة مختلفة جاهزة.");
      scheduleTimeout(() => setLevelIndex(value => value + 1), 650);
    } else {
      const totals = accumulateGameLevel(runTotalsRef.current, levelTotals);
      runTotalsRef.current = totals;
      const finalHud: WorldHud = { ...levelHud, score: totals.score, collectibles: totals.collectibles, combo: totals.bestCombo, completed: true };
      onHud(finalHud);
      setFeedback(isEnglishRef.current ? "You completed every Coloring level." : "أكملت جميع مستويات تلوين ذِكر.");
      onResult(finalHud);
    }
  }, [complete, levelIndex, onHud, onResult, onSound, paintedThisLevel, rules.completionBonus, scheduleTimeout]);

  return (
    <KidsGameStage theme="garden" ariaLabel={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.zikr-coloring")}><KidsGameWorld gameId="zikr-coloring" />
      <KidsGameHeader eyebrow="ZIKR COLORING" title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.zikr-coloring-studio")} description={isEnglish ? current.subtitleEn : current.subtitle} right={<div className="hidden w-52 sm:block"><KidsProgress value={(paintedThisLevel / rules.regionTarget) * 100} label={levelLabel(levelIndex, isEnglish)} /></div>} />
      <div className="mx-4 mt-4 grid gap-4 sm:mx-6 lg:grid-cols-[1fr_.72fr]">
        <div className="rounded-[2rem] border border-white/10 bg-black/20 p-4 sm:p-6">
          <div className="rounded-[1.7rem] border border-brand-gold/15 bg-[#071923] p-3 sm:p-5">{coloringSvg(current.id, index => fills[index] || "#14303a", paint, isEnglish)}</div>
          <div className="mt-4 flex flex-wrap gap-2">{[...COLOR_PALETTE, ...customColors].map((color, index) => <button key={color} type="button" onClick={() => setSelectedColor(color)} disabled={paused} aria-label={(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.choose-color")) + (index + 1)} className={"h-11 w-11 rounded-full border-2 transition " + (selectedColor === color ? "scale-110 border-white shadow-lg" : "border-white/15")} style={{ background: color }} />)}<button type="button" onClick={mixColor} disabled={paused} className="min-h-11 rounded-xl border border-brand-gold/30 px-4 py-2 text-xs font-black text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.mix")}</button><button type="button" onClick={undo} disabled={!history.length || paused} className="min-h-11 rounded-xl border border-white/10 px-4 py-2 text-sm text-brand-cream/70">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.undo")}</button></div>
        </div>
        <div className="space-y-3">
          <div className="rounded-[2rem] border border-white/10 bg-black/20 p-5"><div className="flex items-center justify-between"><div><p className="text-xs font-black tracking-[0.18em] text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.level")}</p><h4 className="mt-1 text-xl font-black text-brand-cream">{isEnglish ? current.titleEn : current.title}</h4><p className="mt-1 text-xs text-brand-cream/45">{paintedThisLevel}/{rules.regionTarget} {t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.regions")}</p></div><KidCharacter variant="reader" state={complete ? "celebrate" : "idle"} size={70} /></div><div className="mt-4 grid grid-cols-2 gap-2">{Array.from({ length: 10 }, (_, i) => <StarToken key={i} size={27} active={i < paintedThisLevel} />)}</div></div>
          <div className="rounded-[2rem] border border-brand-emerald/15 bg-brand-emerald/[0.04] p-5"><p className="text-sm leading-7 text-brand-cream/65">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.each-level-uses-a-different-picture-and-co")}</p></div>
        </div>
      </div>
      <GameToast tone={complete && levelIndex === KIDS_LEVEL_COUNT - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}
