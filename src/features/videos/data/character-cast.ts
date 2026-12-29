/**
 * The drawn cast, as the repository actually holds it.
 *
 * This file is the one list the public characters page reads. Every entry names a directory under
 * public/video/shows/characters/ that exists at this commit, the series the scripts give it in
 * content/studio/series/*.md (`characters:` in the front matter), and which of the five blocks in
 * public/video/shows/characters/CANON.md are on disk for it.
 *
 * Two rules it is built to keep:
 *   - a character with no art has no entry, because a card without a picture is a promise the
 *     page cannot keep. فريق الصف is in the series list with no characters for that reason: its
 *     five children are being drawn and join here when their files land.
 *   - the state count is read from the files, not from what the character ought to have. فلفل is
 *     a cat and has no mouth sheet; the page says four of five instead of showing a block that
 *     does not exist.
 *
 * The cards are 480x640 WebP cut by scripts/characters/cutcastcards.py from the first block the
 * canonical order finds present (turnaround, poses, expressions, speech_shapes, blink, head_turn),
 * read out of content/studio/character-blocks.json - the same manifest the readiness table reads.
 * A character may name its card there instead: ليل does, because his neutral standing render is the
 * card and his expressions block is a grid of heads, not a figure. The full sheets stay where they are
 * and are not shipped to a reader: a turnaround is 1672x941 and about a megabyte, and sixteen of
 * them on one page is a phone bill, not a gallery.
 */

export type CharacterStateKey = "turnaround" | "expressions" | "poses" | "mouths" | "blinkTurn";

/** The five blocks CANON.md counts, in the order it counts them. */
export const CHARACTER_STATE_ORDER: readonly CharacterStateKey[] = [
  "turnaround",
  "expressions",
  "poses",
  "mouths",
  "blinkTurn",
];

export const CHARACTER_STATE_LABELS: Record<CharacterStateKey, { ar: string; en: string }> = {
  turnaround: { ar: "أربع زوايا", en: "Four angles" },
  expressions: { ar: "تعبيرات", en: "Expressions" },
  poses: { ar: "وضعيات", en: "Poses" },
  mouths: { ar: "أشكال بوق", en: "Mouth shapes" },
  blinkTurn: { ar: "رمشة وحركة راس", en: "Blink and head turn" },
};

export type CastSeriesId =
  | "nour-wa-filfil"
  | "seeif-wal-bahr"
  | "hakayat-am-salem"
  | "fareeq-el-saff"
  | "layl"
  | "uncast";

export type CastSeries = {
  id: CastSeriesId;
  nameAr: string;
  nameEn: string;
  kindAr: string;
  kindEn: string;
  descriptionAr: string;
  descriptionEn: string;
  /** A page a reader can open for the series, when one exists. */
  href?: string;
};

export type CastCharacter = {
  slug: string;
  nameAr: string;
  nameEn: string;
  seriesId: CastSeriesId;
  /** Card art, cut from the character's own turnaround. */
  card: string;
  /** Which of the five blocks exist on disk for this character. */
  states: readonly CharacterStateKey[];
  /** Blocks the art deliberately does not have. A cat does not speak; that is not a gap. */
  notApplicable?: readonly CharacterStateKey[];
  /** Something the art or the scripts say about the character, when they say anything. */
  noteAr?: string;
  noteEn?: string;
};

export const CAST_SERIES: readonly CastSeries[] = [
  {
    id: "nour-wa-filfil",
    nameAr: "نور وقطتها فلفل",
    nameEn: "Nour and her cat Filfil",
    kindAr: "مسلسل قصصي",
    kindEn: "Story series",
    descriptionAr: "أربع حلقات تبدأ بمفتاح ستي زينب: مفتاح مش معاها، وخيط مقطوع، وتلات عقد، وزيارة.",
    descriptionEn: "Four episodes that begin with Sitt Zaynab's key: a missing key, a cut string, three knots, and a visit.",
  },
  {
    id: "seeif-wal-bahr",
    nameAr: "سيف والبحر",
    nameEn: "Seeif and the Sea",
    kindAr: "مسلسل قصصي",
    kindEn: "Story series",
    descriptionAr: "أربع حلقات على المرسى: مكنة وقفت، وشق في المركب، وشبكة غريب، وراكب.",
    descriptionEn: "Four episodes at the harbour: an engine that stopped, a crack in the boat, a stranger's net, and a passenger.",
  },
  {
    id: "hakayat-am-salem",
    nameAr: "حكايات عم سالم",
    nameEn: "The Tales of Uncle Salem",
    kindAr: "برنامج",
    kindEn: "Programme",
    descriptionAr: "عم سالم يفتح الحكاية بمصدرها المكتوب على الشاشة قبل أن يحكيها.",
    descriptionEn: "Uncle Salem opens each tale with its written source on screen before he tells it.",
  },
  {
    id: "fareeq-el-saff",
    nameAr: "فريق الصف",
    nameEn: "The Class Team",
    kindAr: "مسلسل قصصي",
    kindEn: "Story series",
    descriptionAr: "ثلاث حلقات: الدفتر اللي مش هنا، والسوق، وبالقلم الرصاص. أوراق شخصياته قيد الرسم وتظهر هنا حين تكتمل.",
    descriptionEn: "Three episodes: the missing notebook, the market, and in pencil. Its character sheets are being drawn and appear here when they are finished.",
  },
  {
    id: "layl",
    nameAr: "ليل",
    nameEn: "Layl",
    kindAr: "برنامج قصير",
    kindEn: "Short programme",
    descriptionAr: "ليل يتكلم في دقيقتين عن شيء واحد يخصّ يومك، وكل حلقة بمصدرها المكتوب.",
    descriptionEn: "Layl talks for two minutes about one thing that touches your day, with a written source for every episode.",
    href: "/layl",
  },
  {
    id: "uncast",
    nameAr: "شخصيات بلا مسلسل بعد",
    nameEn: "Not yet cast",
    kindAr: "أوراق مرسومة",
    kindEn: "Drawn sheets",
    descriptionAr: "أوراق اترسمت ولسه ما دخلتش مسلسل. بتفضل هنا لحد ما تلاقي حدها.",
    descriptionEn: "Sheets that are drawn and have no series yet. They stay here until they find one.",
  },
];

const ALL_STATES: readonly CharacterStateKey[] = CHARACTER_STATE_ORDER;

/**
 * Order inside a series follows the scripts' own cast line, so the page reads the way the episode
 * reads. `states` is the file listing at this commit, not an intention.
 */
export const CAST_CHARACTERS: readonly CastCharacter[] = [
  {
    slug: "nour",
    nameAr: "نور",
    nameEn: "Nour",
    seriesId: "nour-wa-filfil",
    card: "/video/shows/characters/nour/nour-card.webp",
    states: ALL_STATES,
    noteAr: "طفلة في العاشرة.",
    noteEn: "A girl of ten.",
  },
  {
    slug: "filfil",
    nameAr: "فلفل",
    nameEn: "Filfil",
    seriesId: "nour-wa-filfil",
    card: "/video/shows/characters/filfil/filfil-card.webp",
    states: ["turnaround", "expressions", "poses", "blinkTurn"],
    notApplicable: ["mouths"],
    noteAr: "قطة نور. ورقة البوق مش ناقصة، هي مش موجودة بالتصميم: قطة مش بتتكلم.",
    noteEn: "Nour's cat. The mouth sheet is not missing, it does not exist by design: a cat does not speak.",
  },
  {
    slug: "zeynab",
    nameAr: "ستي زينب",
    nameEn: "Sitt Zaynab",
    seriesId: "nour-wa-filfil",
    card: "/video/shows/characters/zeynab/zeynab-card.webp",
    states: ALL_STATES,
    noteAr: "جدة نور، في الثمانين.",
    noteEn: "Nour's grandmother, in her eighties.",
  },
  {
    slug: "yasin",
    nameAr: "ياسين",
    nameEn: "Yasin",
    seriesId: "nour-wa-filfil",
    card: "/video/shows/characters/yasin/yasin-card.webp",
    states: ALL_STATES,
    noteAr: "طفل في العاشرة، بجرح على ركبته وشنطة على كتفه.",
    noteEn: "A boy of about ten, a graze on his knee and a bag on his shoulder.",
  },
  {
    slug: "seif",
    nameAr: "سيف",
    nameEn: "Seif",
    seriesId: "seeif-wal-bahr",
    card: "/video/shows/characters/seif/seif-card.webp",
    states: ALL_STATES,
  },
  {
    slug: "rajab",
    nameAr: "عم رجب",
    nameEn: "Uncle Ragab",
    seriesId: "seeif-wal-bahr",
    card: "/video/shows/characters/rajab/rajab-card.webp",
    states: ALL_STATES,
    noteAr: "طاقية كحلي وشنب أبيض وندبة على خده.",
    noteEn: "A navy cap, a white moustache, and a scar on his cheek.",
  },
  {
    slug: "hasan",
    nameAr: "حسن",
    nameEn: "Hassan",
    seriesId: "seeif-wal-bahr",
    card: "/video/shows/characters/hasan/hasan-card.webp",
    states: ALL_STATES,
    noteAr: "شعر مجعد وحلق في ودنه وقميص أحمر.",
    noteEn: "Curly hair, a hoop in his ear, a red shirt.",
  },
  {
    slug: "salem",
    nameAr: "عم سالم",
    nameEn: "Uncle Salem",
    seriesId: "hakayat-am-salem",
    card: "/video/shows/characters/salem/salem-card.webp",
    states: ALL_STATES,
    noteAr: "صاحب الحكايات، بيبدأ كل حكاية بمصدرها.",
    noteEn: "The teller of the tales, who opens each one with its source.",
  },
  {
    slug: "hamada",
    nameAr: "حمادة",
    nameEn: "Hamada",
    seriesId: "hakayat-am-salem",
    card: "/video/shows/characters/hamada/hamada-card.webp",
    states: ALL_STATES,
  },
  {
    slug: "omkhalil",
    nameAr: "أم خليل",
    nameEn: "Umm Khalil",
    seriesId: "hakayat-am-salem",
    card: "/video/shows/characters/omkhalil/omkhalil-card.webp",
    states: ALL_STATES,
  },
  {
    slug: "soliman",
    nameAr: "الحاج سليمان",
    nameEn: "Hajj Soliman",
    seriesId: "hakayat-am-salem",
    card: "/video/shows/characters/soliman/soliman-card.webp",
    states: ALL_STATES,
    noteAr: "عكاز في إيده وسبحة.",
    noteEn: "A walking stick in his hand and prayer beads.",
  },
  {
    slug: "mostafa",
    nameAr: "مصطفى",
    nameEn: "Mostafa",
    seriesId: "hakayat-am-salem",
    card: "/video/shows/characters/mostafa/mostafa-card.webp",
    states: ALL_STATES,
  },
  {
    slug: "layl",
    nameAr: "ليل",
    nameEn: "Layl",
    seriesId: "layl",
    card: "/video/shows/characters/layl/layl-card.webp",
    states: ALL_STATES,
    noteAr: "مقدّم البرنامج، ومعه مجموعة الحالات كاملة ومعها الريج اللي بيحرّكه.",
    noteEn: "The presenter, with his full state set and the rig that animates him.",
  },
  {
    slug: "fathi",
    nameAr: "عم فتحي",
    nameEn: "Uncle Fathi",
    seriesId: "uncast",
    card: "/video/shows/characters/fathi/fathi-card.webp",
    states: ALL_STATES,
    noteAr: "أصلع من فوق، شنب رمادي، والكم الشمال فاضي ومثبت.",
    noteEn: "Bald on top, grey moustache, and a pinned, empty left sleeve.",
  },
  {
    slug: "ruwad",
    nameAr: "الرواد",
    nameEn: "Al-Ruwad",
    seriesId: "uncast",
    card: "/video/shows/characters/ruwad/ruwad-card.webp",
    states: ALL_STATES,
    noteAr: "تلاتة على طربيزة واحدة، وصوت واحد: واحد بس اللي بيتكلم.",
    noteEn: "Three at one table with one voice: only one of them speaks.",
  },
  {
    slug: "huda",
    nameAr: "هدى",
    nameEn: "Huda",
    seriesId: "uncast",
    card: "/video/shows/characters/huda/huda-card.webp",
    states: ALL_STATES,
  },
];

export function charactersForSeries(seriesId: CastSeriesId): CastCharacter[] {
  return CAST_CHARACTERS.filter((character) => character.seriesId === seriesId);
}

/** The blocks this character is actually expected to have: the five, less the deliberate absences. */
export function requiredStates(character: Pick<CastCharacter, "notApplicable">): CharacterStateKey[] {
  const absent = character.notApplicable ?? [];
  return CHARACTER_STATE_ORDER.filter((state) => !absent.includes(state));
}

export function isCharacterComplete(character: Pick<CastCharacter, "states" | "notApplicable">): boolean {
  return character.states.length === requiredStates(character).length;
}
