// ZIKR app — core: language, storage, data pack, prayer times, small helpers.
// No framework, no network for anything a screen shows: every dataset comes from
// the pack inside the bundle, loaded once and kept in memory.

export const state = {
  lang: "ar",
  tab: "today",
  stack: [],
  data: {},
  meta: null,
  player: null,
  toastTimer: 0,
};

const STORE_KEY = "zikr.app.v1";

export const store = {
  read() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    } catch {
      return {};
    }
  },
  write(patch) {
    const next = { ...store.read(), ...patch };
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
    return next;
  },
  get(key, fallback = null) {
    const value = store.read()[key];
    return value === undefined ? fallback : value;
  },
};

// ------------------------------------------------------------------ words

const WORDS = {
  ar: {
    appName: "ذِكرٌ",
    tabs: { today: "اليوم", read: "اقرأ", listen: "استمع", library: "المكتبة", you: "أنت" },
    nextPrayer: "الصلاة القادمة",
    remaining: "باقي",
    prayers: { fajr: "الفجر", sunrise: "الشروق", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء" },
    todaysVerse: "آية اليوم",
    continueReading: "أكمل من حيث وقفت",
    dhikrToday: "ذكر اليوم",
    dhikrHint: "اضغط العدّاد لكل تسبيحة",
    reset: "تصفير",
    saved: "المحفوظ",
    savedEmpty: "لا شيء محفوظ بعد. احفظ آية أو دعاءً من شريطها.",
    surahs: "السور",
    searchSurah: "ابحث عن سورة",
    ayah: "آية",
    tafsir: "التفسير",
    save: "حفظ",
    savedToast: "تم الحفظ",
    removedToast: "أُزيل من المحفوظ",
    listen: "الاستماع",
    reciter: "القارئ",
    chooseReciter: "اختر القارئ",
    play: "تشغيل",
    pause: "إيقاف",
    stop: "إغلاق",
    library: "المكتبة",
    tiyar: "تيار الذكر",
    tiyarSub: "بطاقة واحدة في الشاشة",
    tiyarCards: "بطاقة",
    tiyarOf: "من",
    tiyarSource: "المصدر",
    tiyarOpen: "افتح",
    tiyarListen: "استمع",
    tiyarPick: "اختر إجابة",
    tiyarRight: "صح.",
    tiyarNotQuite: "مش دقيق.",
    tiyarArabicOnly: "هذه البطاقة عربية فقط: لا ترجمة إنجليزية لها بعد.",
    tiyarEmpty: "لا بطاقات في هذا التصنيف.",
    tiyarFamilies: { all: "الكل", word: "كلمة", tale: "حكاية", voice: "صوت", question: "سؤال" },
    tiyarKinds: {
      ayah: "آية",
      hadith: "حديث",
      dua: "دعاء",
      story: "حكاية",
      battle: "غزوة",
      seerah: "سيرة",
      prophet: "نبي",
      recitation: "تلاوة",
      question: "سؤال",
      teaser: "مقطع",
    },
    duas: "الأدعية",
    hadith: "الحديث",
    articles: "المقالات",
    prophets: "قصص الأنبياء",
    collections: "الكتب",
    readArticle: "اقرأ المقال",
    you: "أنت",
    language: "اللغة",
    arabic: "العربية",
    english: "English",
    prayerCity: "مواقيت الصلاة",
    city: "المدينة",
    offlinePack: "المكتبة على الجهاز",
    offlineNote: "كل ما في التطبيق محفوظ داخل الجهاز ويعمل بلا إنترنت.",
    about: "عن التطبيق",
    aboutBody: "تطبيق ذِكرٌ للقرآن والذكر، يعمل دون اتصال بالموقع.",
    progress: "ما قرأته",
    nothingYet: "لم تبدأ بعد",
    openSurah: "افتح سورة",
    minutesAgo: "منذ قليل",
    loading: "جارٍ التحميل…",
    error: "تعذر فتح البيانات",
    verses: "آيات",
    back: "رجوع",
    noResults: "لا نتائج",
    verseOfDay: "آية اليوم",
    close: "إغلاق",
    times: "المواقيت",
    settings: "الإعدادات",
    history: "الغزوات والفتوحات",
    battleUnit: "غزوة",
    conquestUnit: "فتحًا",
    battles: "الغزوات",
    conquests: "الفتوحات",
    stages: "المحطات والأحداث",
    noStages: "لا توجد محطات منشورة إضافية لهذا السجل.",
    hijriDate: "التاريخ الهجري",
    gregorianDate: "التاريخ الميلادي",
    location: "الموقع",
    leader: "القائد",
    contested: "مواضع الخلاف بين المصادر",
    weakReports: "أخبار منقولة بصيغتها",
    notRecorded: "ما لم يُكتب، ولماذا",
    sources: "المصادر",
    references: "المراجع",
    kids: "ألعاب الأطفال",
    kidsGames: "لعبة",
    kidsOnePlayable: "لعبة واحدة تعمل اليوم",
    kidsCount: "ما في التطبيق",
    kidsIntro: "{n} لعبة في الموقع. في التطبيق اليوم {p} لعبة تعمل بالكامل، والباقي مذكور كما هو مع «قريبًا».",
    kidsNotBuilt: "هذه اللعبة لم تُبنَ في التطبيق بعد. تُعرض هنا بوصفها ومراحلها حتى لا يفتح القارئ لعبة لا تعمل.",
    soon: "قريبًا",
    levels: "مراحل",
    age: "العمر",
    difficulty: "الصعوبة",
    objectives: "الأهداف",
    board: "اللوح",
    level: "المرحلة",
    nextLevel: "اللوح التالي",
    quizDone: "انتهى الاختبار",
    quizScore: "أجبت عن {n} من {m} إجابة صحيحة.",
    quizRight: "إجابة صحيحة.",
    quizWrong: "ليست الإجابة الصحيحة، والصواب مظلل.",
    nextQuestion: "السؤال التالي",
    missionSteps: "خطوات المهمة",
    missionDone: "أحسنت",
    missionDoneBody: "أتممت المهمة اليوم. تعود فارغة غدًا، لأن العادة تُبنى بالتكرار لا بالسجل.",
    cleanupHint: "اختر شيئًا من الأعلى، ثم اختر الركن الذي ينتمي إليه.",
    cleanupEmptyZone: "لا شيء بعد",
    cleanupDone: "أحسنت، رُتّب المكان",
    cleanupDoneBody: "كل شيء في ركنه الصحيح.",
    wuduHint: "رتّب خطوات الوضوء بالترتيب الصحيح، من النية إلى غسل القدمين.",
    wuduEmpty: "اختر الخطوة الأولى من الأسفل.",
    wuduMistakes: "الخطوات الخاطئة: {n}",
    wuduDone: "أحسنت، هذا ترتيب الوضوء كاملًا.",
    puzzleHint: "رتّب الكلمات لتكوين الآية: اضغط كلمة لإضافتها، واضغط كلمة في السطر لإرجاعها.",
    puzzleEmpty: "ابدأ باختيار الكلمات من الأسفل.",
    puzzleDone: "أحسنت، هذا هو ترتيب الآية.",
    puzzleWrong: "الترتيب غير صحيح، جرّب مرة أخرى.",
    nextPuzzle: "آية أخرى",
    moves: "المحاولات",
    pairs: "الأزواج",
    best: "أفضل نتيجة",
    restart: "من جديد",
    memoryHint: "اقلب بطاقتين: طابق كل موقف مع الذكر المناسب له.",
    memoryWon: "أحسنت",
    memoryWonBody: "أكملت اللوح في {n} محاولة.",
    searchTitle: "بحث شامل",
    searchIntro: "في كل ما على الجهاز",
    searchPlaceholder: "ابحث في القرآن والحديث والأنبياء والمقالات…",
    searchTooShort: "اكتب حرفين على الأقل للبحث.",
    searchResults: "{n} نتيجة",
    searchNoResults: "لا توجد نتائج لـ \"{q}\". جرّب كلمات أخرى.",
    mushaf: "المصحف الشريف",
    mushafUnit: "صفحة",
    mushafSub: "صفحة صفحة، كما في المصحف المطبوع",
    profile: "التعريف",
    birthPlace: "مكان النشأة",
    deathPlace: "مكان الوفاة",
    storySections: "القصة والمحتوى",
    noSections: "لا توجد أقسام منشورة لهذا النبي بعد.",
    israiliyyat: "ما جاء من الإسرائيليات",
    historyNote: "فهرس زمني للمادة المنشورة، مع التفريق بين السرد التعليمي والمصدر التاريخي عند توفر بياناته.",
  },
  en: {
    appName: "ZIKR",
    tabs: { today: "Today", read: "Read", listen: "Listen", library: "Library", you: "You" },
    nextPrayer: "Next prayer",
    remaining: "in",
    prayers: { fajr: "Fajr", sunrise: "Sunrise", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" },
    todaysVerse: "Verse of the day",
    continueReading: "Continue where you stopped",
    dhikrToday: "Today's dhikr",
    dhikrHint: "Tap the ring for each repetition",
    reset: "Reset",
    saved: "Saved",
    savedEmpty: "Nothing saved yet. Save a verse or a supplication from its bar.",
    surahs: "Surahs",
    searchSurah: "Find a surah",
    ayah: "Verse",
    tafsir: "Tafsir",
    save: "Save",
    savedToast: "Saved",
    removedToast: "Removed",
    listen: "Listen",
    reciter: "Reciter",
    chooseReciter: "Choose a reciter",
    play: "Play",
    pause: "Pause",
    stop: "Close",
    library: "Library",
    tiyar: "Tiyar al-Dhikr",
    tiyarSub: "one card per screen",
    tiyarCards: "cards",
    tiyarOf: "of",
    tiyarSource: "Source",
    tiyarOpen: "Open",
    tiyarListen: "Listen",
    tiyarPick: "Pick an answer",
    tiyarRight: "That is right.",
    tiyarNotQuite: "Not quite.",
    tiyarArabicOnly: "Arabic only: this card has no English text yet.",
    tiyarEmpty: "No cards in this family.",
    tiyarFamilies: { all: "All", word: "Word", tale: "Story", voice: "Voice", question: "Question" },
    tiyarKinds: {
      ayah: "Verse",
      hadith: "Hadith",
      dua: "Dua",
      story: "Story",
      battle: "Battle",
      seerah: "Seerah",
      prophet: "Prophet",
      recitation: "Recitation",
      question: "Question",
      teaser: "Clip",
    },
    duas: "Supplications",
    hadith: "Hadith",
    articles: "Articles",
    prophets: "Prophets",
    collections: "Collections",
    readArticle: "Read",
    you: "You",
    language: "Language",
    arabic: "العربية",
    english: "English",
    prayerCity: "Prayer times",
    city: "City",
    offlinePack: "Library on this device",
    offlineNote: "Everything in the app is stored on the device and works without internet.",
    about: "About",
    aboutBody: "ZIKR for Quran and remembrance, working without the website.",
    progress: "Your reading",
    nothingYet: "Not started yet",
    openSurah: "Open a surah",
    minutesAgo: "a moment ago",
    loading: "Loading…",
    error: "The data could not be opened",
    verses: "verses",
    back: "Back",
    noResults: "No results",
    verseOfDay: "Verse of the day",
    close: "Close",
    times: "Times",
    settings: "Settings",
    history: "Battles and conquests",
    battleUnit: "battles",
    conquestUnit: "conquests",
    battles: "Battles",
    conquests: "Conquests",
    stages: "Stages and events",
    noStages: "No further published stages for this record.",
    hijriDate: "Hijri date",
    gregorianDate: "Gregorian date",
    location: "Location",
    leader: "Commander",
    contested: "Where the sources disagree",
    weakReports: "Reports transmitted as they stand",
    notRecorded: "What was not written, and why",
    sources: "Sources",
    references: "References",
    kids: "Kids games",
    kidsGames: "games",
    kidsOnePlayable: "one playable today",
    kidsCount: "What is in the app",
    kidsIntro: "{n} games on the site. In the app {p} is fully playable today; the rest are listed as they are, marked coming soon.",
    kidsNotBuilt: "This game is not built in the app yet. It is shown here with its description and levels so nobody opens a game that does not play.",
    soon: "Soon",
    levels: "levels",
    age: "Age",
    difficulty: "Difficulty",
    objectives: "Objectives",
    board: "Board",
    level: "Level",
    nextLevel: "Next board",
    quizDone: "Quiz finished",
    quizScore: "You answered {n} of {m} correctly.",
    quizRight: "That is right.",
    quizWrong: "Not quite. The right answer is highlighted.",
    nextQuestion: "Next question",
    missionSteps: "The mission's steps",
    missionDone: "Well done",
    missionDoneBody: "You finished the mission today. It starts empty tomorrow, because a habit is built by repeating it, not by keeping the record.",
    cleanupHint: "Choose something above, then choose the corner it belongs to.",
    cleanupEmptyZone: "nothing yet",
    cleanupDone: "Well done, the room is tidy",
    cleanupDoneBody: "Everything is in its right place.",
    wuduHint: "Put the steps of wudu in order, from the intention to washing the feet.",
    wuduEmpty: "Choose the first step below.",
    wuduMistakes: "Wrong steps: {n}",
    wuduDone: "That is wudu in its full order.",
    puzzleHint: "Put the words in order: tap a word to add it, tap a word in the line to take it back.",
    puzzleEmpty: "Start by choosing the words below.",
    puzzleDone: "That is the verse in order.",
    puzzleWrong: "That order is not right. Try again.",
    nextPuzzle: "Another verse",
    moves: "Moves",
    pairs: "Pairs",
    best: "Best",
    restart: "Play again",
    memoryHint: "Turn two cards: match each situation with the dhikr that belongs to it.",
    memoryWon: "Well done",
    memoryWonBody: "You finished the board in {n} moves.",
    searchTitle: "Search",
    searchIntro: "everything on the device",
    searchPlaceholder: "Search the Quran, hadith, prophets and articles…",
    searchTooShort: "Type at least two characters to search.",
    searchResults: "{n} results",
    searchNoResults: "No results for \"{q}\". Try different words.",
    mushaf: "The Mushaf",
    mushafUnit: "pages",
    mushafSub: "page by page, as printed",
    profile: "Profile",
    birthPlace: "Born and raised",
    deathPlace: "Place of death",
    storySections: "Story and content",
    noSections: "No story sections are published for this prophet yet.",
    israiliyyat: "From the Isra'iliyyat",
    historyNote: "A chronological index of the published material, keeping the teaching account and the historical source apart wherever the record allows.",
  },
};

export const t = (key) => {
  const path = key.split(".");
  let node = WORDS[state.lang];
  for (const part of path) node = node?.[part];
  return node ?? key;
};

export const isAr = () => state.lang === "ar";

export const ar = (value) => (isAr() ? value : value);

// Arabic-Indic digits for the Arabic interface, Latin digits for English.
const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
export function num(value) {
  const text = String(value);
  if (!isAr()) return text;
  return text.replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

export function pick(record, arKey, enKey) {
  return isAr() ? record[arKey] || record[enKey] || "" : record[enKey] || record[arKey] || "";
}

// ------------------------------------------------------------------- data

const cache = new Map();

/**
 * One hadith book resident at a time, and the eviction point is here rather than in a screen.
 *
 * Every `load()` used to be cached forever, which was invisible while the pack held 2,964 hadiths
 * and stops being invisible now that it holds 36,296. Measured on V8: the complete corpus parses
 * into about 126 MiB of heap, one book (bukhari, 7,539 rows) into 11.7 MiB. A reader who opens a few
 * books would have kept every one of them parsed, so "we only load one book" would have been true
 * of the network and false of memory.
 *
 * The file is still fetched per book and the HTTP cache still holds it (cache: "force-cache"), so
 * evicting here costs a re-parse, never a re-download. Re-inserting on every hit keeps the map in
 * least-recently-used order, so navigating back into the book you just left re-parses once rather
 * than every screen.
 */
const HADITH_PREFIX = "hadith/";
const MAX_RESIDENT_HADITH_BOOKS = 1;

function remember(path, json) {
  cache.delete(path);
  cache.set(path, json);
  if (!path.startsWith(HADITH_PREFIX)) return;
  const books = [...cache.keys()].filter((key) => key.startsWith(HADITH_PREFIX));
  for (const stale of books.slice(0, Math.max(0, books.length - MAX_RESIDENT_HADITH_BOOKS))) {
    cache.delete(stale);
  }
}

export async function load(path) {
  if (cache.has(path)) {
    const cached = cache.get(path);
    // Re-insert so the least-recently-used book is the one evicted, not the one that happens to be
    // first in insertion order.
    remember(path, cached);
    return cached;
  }
  const response = await fetch(`data/${path}`, { cache: "force-cache" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const json = await response.json();
  remember(path, json);
  return json;
}

/**
 * What is resident right now, for the tests and for a reader-facing diagnostic.
 *
 * Named for what it counts - hadith book slugs - because it is NOT the app's footprint. The search
 * index is a separate 33.7 MiB of heap and is held on purpose (see SEARCH_INDEX_RESIDENT_NOTE).
 * A diagnostic that reads as "one book, so 12 MiB" while the process holds 46 is the same kind of
 * half-truth this whole change exists to remove.
 */
export function residentHadithBookSlugs() {
  return [...cache.keys()].filter((key) => key.startsWith(HADITH_PREFIX));
}

/**
 * The decision this file makes about the search index, written down so it is a decision.
 *
 * `search-index.json` is 43,017 entries, 14.8 MiB of text, and costs 33.7 MiB of heap once parsed
 * (measured on V8 2026-12-19: parse 91 ms). It is deliberately NOT evicted: it is loaded on the
 * first search and held, because re-parsing 91 ms on every search is a worse experience than 33.7
 * MiB held, and the eviction rule above covers hadith books only for exactly that reason. If that
 * number ever becomes the thing that pushes a device over its heap budget, the lever is a sharded
 * index searched per book and merged, not a cache timeout here.
 */
export const SEARCH_INDEX_RESIDENT_NOTE = "search-index.json is held deliberately: 43,017 entries, 14.8 MiB of text, 33.7 MiB of heap, 91 ms to parse";

export async function bootstrapData() {
  state.meta = await load("meta.json");
  state.data.surahs = await load("surahs.json");
}

export const surahName = (surah) => (isAr() ? surah.ar : surah.tr || surah.en);

// The pack stores the revelation place as the source's Latin word ("Meccan",
// "Medinan"). The web maps it for display (src/features/quran/components/surah-search.tsx
// and src/features/search/services/search.ts do the same), so the app maps it in one
// place instead of printing the English word inside an Arabic sentence.
export function placeLabel(place) {
  const value = String(place || "").toLowerCase();
  if (value.startsWith("mecc") || value.startsWith("makk")) return isAr() ? "مكية" : "Meccan";
  if (value.startsWith("medin") || value.startsWith("madin")) return isAr() ? "مدنية" : "Medinan";
  return place ? String(place) : "";
}

// ------------------------------------------------------------ prayer times

const METHODS = {
  egypt: { fajr: 19.5, isha: 17.5, asr: 1 },
  mwl: { fajr: 18, isha: 17, asr: 1 },
  umm: { fajr: 18.5, isha: 18.5, asr: 1 },
};

const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function julian(date) {
  let y = date.getFullYear();
  let m = date.getMonth() + 1;
  const d = date.getDate();
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
}

export function prayerTimes(date, lat, lng, method = "egypt") {
  const m = METHODS[method] || METHODS.egypt;
  // Solar position at 0h UT on the given day (standard PrayTimes algorithm),
  // then each prayer as an hour angle from solar noon. Validated against the
  // Egyptian General Authority times for Cairo to within a minute.
  const jd = julian(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())));
  const jc = jd - 2451545.0;
  const g = rad(357.529 + 0.98560028 * jc);
  // Mean longitude grows without bound from the epoch; bring it back into one
  // turn before it is divided into hours, or the equation of time carries the
  // whole offset and every prayer lands days away from today.
  let q = (280.459 + 0.98564736 * jc) % 360;
  if (q < 0) q += 360;
  const L = rad(q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const e = rad(23.439 - 0.00000036 * jc);
  const decl = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = deg(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))) / 15;
  let eqt = q / 15 - ra;
  eqt = ((eqt % 24) + 24) % 24;
  if (eqt > 12) eqt -= 24;
  const tz = -date.getTimezoneOffset() / 60;
  const dhuhr = 12 + tz - lng / 15 - eqt;

  // T(alt): hours from solar noon at which the sun sits at `alt` degrees.
  // Horizon prayers pass a negative altitude (a depression angle).
  const T = (altDeg) => {
    const cosH =
      (Math.sin(rad(altDeg)) - Math.sin(rad(lat)) * Math.sin(decl)) /
      (Math.cos(rad(lat)) * Math.cos(decl));
    if (cosH > 1 || cosH < -1) return null;
    return deg(Math.acos(cosH)) / 15;
  };

  const asrAlt = deg(Math.atan(1 / (m.asr + Math.tan(Math.abs(rad(lat) - decl)))));
  const toDate = (hours) => {
    if (hours === null || Number.isNaN(hours)) return null;
    const d = new Date(date);
    const total = Math.round(hours * 60);
    d.setHours(Math.floor(total / 60), ((total % 60) + 60) % 60, 0, 0);
    return d;
  };

  return [
    { key: "fajr", at: toDate(dhuhr - T(-m.fajr)) },
    { key: "sunrise", at: toDate(dhuhr - T(-0.833)) },
    { key: "dhuhr", at: toDate(dhuhr + 1 / 60) },
    { key: "asr", at: toDate(dhuhr + T(asrAlt)) },
    { key: "maghrib", at: toDate(dhuhr + T(-0.833)) },
    { key: "isha", at: toDate(dhuhr + T(-m.isha)) },
  ];
}

export function nextPrayer(list, now = new Date()) {
  for (const item of list) {
    if (item.at && item.at > now) return item;
  }
  return list.find((item) => item.key === "fajr") || list[0];
}

export function clock(date) {
  if (!date) return "—";
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, "0");
  const suffix = isAr() ? (h < 12 ? "ص" : "م") : h < 12 ? "AM" : "PM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${num(hour12)}:${num(m)} ${suffix}`;
}

export function countdown(target, now = new Date()) {
  if (!target) return "—";
  let diff = Math.max(0, Math.round((target - now) / 60000));
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h > 0) return `${num(h)}${isAr() ? " س " : "h "}${num(m)}${isAr() ? " د" : "m"}`;
  return `${num(m)}${isAr() ? " دقيقة" : " min"}`;
}

// ------------------------------------------------------------------ misc

export function el(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

// Icons are drawn, not typed: a text chevron flips under bidi and ends up
// pointing the wrong way in Arabic, so these are SVG paths that CSS mirrors.
export const chev = `<svg class="chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
export const backIcon = `<svg class="back" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;

export function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// The stored rows repeat: /prophets/musa carries 354 reference rows for 12 distinct
// passages. The web collapses them on the page (src/components/content/content-references.tsx)
// and the app must do the same, or the list buries what the reader came for. Two rows
// are the same row when the link, the locator and the title all match.
export function uniqueReferences(list) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    if (!item) continue;
    const key = [item.url || "", item.locator_ar || item.locator_en || "", item.title_ar || item.title_en || ""].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function toast(message) {
  const existing = document.querySelector(".toast");
  if (existing) existing.remove();
  const node = el(`<div class="toast"><span>${escape(message)}</span></div>`);
  document.body.appendChild(node);
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => node.remove(), 1600);
}

export function sheet(contentHtml) {
  closeSheet();
  const backdrop = el(`<div class="sheet-backdrop" data-sheet-close></div>`);
  const panel = el(`<div class="sheet" role="dialog"><div class="handle"></div>${contentHtml}</div>`);
  document.body.append(backdrop, panel);
  backdrop.addEventListener("click", closeSheet);
  return panel;
}

export function closeSheet() {
  document.querySelectorAll(".sheet, .sheet-backdrop").forEach((node) => node.remove());
}
