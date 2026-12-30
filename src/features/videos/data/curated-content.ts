import type { VideoSource, VideoSourceCategory } from "@/features/videos/services/video-sources";
import { adhkarData, type AdhkarCategoryKey, type AdhkarItem } from "@/features/adhkar/data/adhkar-data";
import { adhkarTimeOfDayFor } from "./adhkar-time-of-day";
import { getServerEnv } from "@/lib/env";
import { buildKidsSeriesEpisode, KIDS_SERIES_EPISODES_PER_SEASON } from "./kids-story-factory";

export type CuratedVideoSource = Omit<VideoSource, "category"> & {
  category: VideoSourceCategory | "other";
  editorialNote?: string;
  /**
   * When this dhikr is said. The seeder picks by the request's own slot, so a morning request
   * cannot be seeded from an entry that says it is an evening dhikr. "any" is said at either.
   * Leave it unset on an entry with a corpus reference: it is then derived from the corpus
   * categories that actually contain the phrase, rather than classified by hand.
   */
  timeOfDay?: "morning" | "evening" | "any";
  /**
   * Where the dhikr text lives. When set, the text, count and reference are read out of
   * src/features/adhkar/data/adhkar-data.ts at seed time instead of being written here, so a
   * correction to a dhikr exists once and reaches the card. `includes` is a distinctive fragment
   * of the phrase, matched against the items in `category`.
   */
  corpus?: { category: AdhkarCategoryKey; includes: string };
  /**
   * A reference into a database corpus row, the other way an entry names its text. Both are live:
   * an entry converted to the adhkar corpus carries `corpus`, and one converted to a hadith, ayah,
   * span or dua carries `sourceRef`. An entry with neither is refused by name; the two are not
   * interchangeable per entry, and the resolver prefers `sourceRef` when an entry somehow has both.
   */
  /**
   * Where the text to narrate comes from. An entry with a reference is narrated from the corpus row it
   * points at; an entry without one cannot be narrated at all.
   *
   * The `text` field on these entries is a production brief, not content: it describes what the video
   * should contain, and it was narrated by mistake in eleven published adhkar videos. The reference is
   * the fix - the text is read from the row, so a brief has nowhere to sit and two copies cannot
   * disagree. Entries are being converted one at a time; until an entry has a reference it is refused
   * by checkNarrationText and by resolveCuratedNarration, by name, rather than narrated.
   */
  sourceRef?: import("@/features/videos/services/curated-source-resolution").CuratedSourceRef;
  /**
   * For a story entry: the span the prose was READ AGAINST, and when.
   *
   * A story film is not a recitation - 28:3-46 is forty-four verses and a twenty-four second film cannot
   * narrate them - so the text is narrative prose that must not contain a claim the span does not carry.
   * That is a human judgement, so it is recorded as one: a named span, a date, and who read it. An entry
   * without this mark cannot be used, which makes the next person adding a story do the reading rather
   * than inherit the assumption that somebody did.
   */
  reviewedAgainstRange?: { fromAyah: number; toAyah: number; reviewedAt: string; reviewer: string };
};

const QURAN = "https://quran.com";
const SUNNAH = "https://sunnah.com";
const ZIKR = getServerEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");

/**
 * Each story points at the span of the surah it actually tells, read against the surah and confirmed at
 * both ends before the ref was written: يوسف 12:4 (the dream) to 12:18 (قميص الدم و«فصبر جميل»), موسى 28:3
 * ("نتلو عليك من نبأ موسى") to 28:46 ("وما كنت بجانب الطور"), نوح 11:25 (the sending) to 11:48 (the
 * landing), أيوب 21:83-84, مريم 3:35 (the vow of her mother) to 3:47 (the annunciation), الكهف 18:9-26,
 * ذو القرنين 18:83 (the question) to 18:98 (the dam).
 *
 * Three entries still carry no ref, and each for its own reason rather than by omission:
 * إبراهيم draws on البقرة والأنعام ومريم وإبراهيم at once, and بدر on الأنفال وآل عمران plus hadith, so
 * neither has one span that is the story rather than a slice of it; and أبو بكر وعمر وخالد are hadith
 * stories whose rows (البخاري 1241, 3683, 3757) have not been matched and read yet.
 *
 * A span is the honest shape for a story, and its length is a real consequence: the يوسف entry named
 * 4-100, which is 97 verses of narration, and no single template slot holds that. It now names the
 * episode it tells (4-18); splitting a longer span into episodes stays the next question rather than
 * something to solve by quietly narrating a slice of a wider claim.
 */
export const CURATED_STORY_SOURCES: CuratedVideoSource[] = [
  { id: "curated-story-musa", sourceRef: { kind: "quran-range", surah: 28, fromAyah: 3, toAyah: 46 }, category: "story", title: "موسى عليه السلام: من الخوف إلى الرسالة", text: "كان فرعون يعلو في الأرض ويستضعف طائفة من أهلها. وأوحى الله إلى أم موسى أن ترضعه، فإذا خافت عليه ألقته في اليم. فالتقطه آل فرعون، وقالت امرأته: قرة عين لي ولك. وردّه الله إلى أمه. ولما بلغ أشده آتاه حكمًا وعلمًا. ثم خرج خائفًا إلى مدين. فسقى للمرأتين. فآواه الرجل وزوّجه ابنته. ولما قضى الأجل وسار بأهله آنس من جانب الطور نارًا، فنودي: يا موسى إني أنا الله رب العالمين.",
    // Read against the span line by line on 2026-12-18, and approved by the owner's delegate before use.
    // The omissions are deliberate and are the part that makes it right: no basket (28:7 says a river),
    // no name for Pharaoh's wife (the Quran gives none), and nothing between the river and the palace
    // (the span does not describe it). A film that says less than the folk version is doing its job.
    reviewedAgainstRange: { fromAyah: 3, toAyah: 46, reviewedAt: "2026-12-18", reviewer: "owner-delegate" }, sourceLabel: "القرآن الكريم — القصص وطه والشعراء", sourceUrl: `${QURAN}/28`, additionalSources: [{ label: "سورة طه", url: `${QURAN}/20` }, { label: "سورة الشعراء", url: `${QURAN}/26` }] },
  { id: "curated-story-yusuf", sourceRef: { kind: "quran-range", surah: 12, fromAyah: 4, toAyah: 18 }, category: "story", title: "يوسف عليه السلام: الصبر الذي لا يبرر الخطأ", text: "رأى يوسف في المنام أحد عشر كوكبًا والشمس والقمر له ساجدين، فأمره أبوه ألا يقصّ الرؤيا على إخوته. قالوا: ليوسف وأخوه أحبّ إلى أبينا منّا ونحن عصبة. وقالوا: اقتلوه أو اطرحوه أرضًا. وأجمعوا أن يجعلوه في غيابة الجبّ، وأوحى الله إليه أنه سينبئهم بأمرهم هذا وهم لا يشعرون. وجاءوا أباهم عشاءً يبكون، وعلى قميصه دم كذب. فقال يعقوب: بل سوّلت لكم أنفسكم أمرًا، فصبرٌ جميل، والله المستعان على ما تصفون. لم يكن صبره تغاضيًا عن الظلم؛ سمّى الأمر باسمه، ثم ترك الحكم لله.",
    // The entry named 12:4-100 and carried a production brief. 97 verses is not one film, and a brief
    // is not a script, so the span is now the episode this entry actually tells: the dream, the
    // brothers' words, the well, the false blood on the shirt, and يعقوب naming the wrong before he
    // says فصبر جميل (12:4-18). Everything the span does not say is left out on purpose - no caravan
    // (12:19), no wolf except as the brothers' claim, no age for يوسف, and no dialogue the verses do
    // not carry. The verse that closes the span is the point of the film: patience that names the
    // wrong rather than excusing it.
    reviewedAgainstRange: { fromAyah: 4, toAyah: 18, reviewedAt: "2026-12-20", reviewer: "instinct-agent" }, sourceLabel: "سورة يوسف — القرآن الكريم، الآيات ٤–١٨", sourceUrl: `${QURAN}/12/4-18` },
  { id: "curated-story-ibrahim", category: "story", title: "إبراهيم عليه السلام: التوحيد والابتلاء", text: "تعرض قصة إبراهيم عليه السلام مواقف متعددة في الدعوة إلى التوحيد، والنظر في آيات الله، والهجرة، وبناء البيت، والابتلاء. يمكن تحويلها إلى سلسلة قصيرة، كل حلقة منها ترتبط بموضع قرآني محدد بدلاً من جمع روايات غير موثقة في قصة واحدة.", sourceLabel: "القرآن الكريم — البقرة والأنعام ومريم وإبراهيم", sourceUrl: `${QURAN}/2`, additionalSources: [{ label: "سورة الأنعام", url: `${QURAN}/6` }, { label: "سورة مريم", url: `${QURAN}/19` }, { label: "سورة إبراهيم", url: `${QURAN}/14` }] },
  { id: "curated-story-nuh", sourceRef: { kind: "quran-range", surah: 11, fromAyah: 25, toAyah: 48 }, category: "story", title: "نوح عليه السلام: الدعوة والصبر الطويل", text: "تروي سورة هود وسورة نوح جانباً من دعوة نوح عليه السلام إلى قومه، وتوضح طول الصبر وتنوع أساليب الدعوة ثم مشهد السفينة والنجاة. ينبغي في الفيديو عدم إضافة أرقام أو أسماء أو تفاصيل زمنية غير ثابتة، مع إبقاء التركيز على النص القرآني.", sourceLabel: "القرآن الكريم — هود ونوح", sourceUrl: `${QURAN}/11`, additionalSources: [{ label: "سورة نوح", url: `${QURAN}/71` }] },
  { id: "curated-story-ayyub", sourceRef: { kind: "quran-range", surah: 21, fromAyah: 83, toAyah: 84 }, category: "story", title: "أيوب عليه السلام: البلاء والدعاء", text: "تقدم الآيات المتعلقة بأيوب عليه السلام نموذجاً في الصبر واللجوء إلى الله عند البلاء. تصلح المادة لفيديو تأملي قصير يركز على الدعاء والرجاء دون اختلاق وصف تفصيلي للمرض أو مدة البلاء ما لم يرد ذلك في مصدر موثوق.", sourceLabel: "القرآن الكريم — الأنبياء وص", sourceUrl: `${QURAN}/21`, additionalSources: [{ label: "سورة ص", url: `${QURAN}/38` }] },
  { id: "curated-story-maryam", sourceRef: { kind: "quran-range", surah: 3, fromAyah: 35, toAyah: 47 }, category: "story", title: "مريم عليها السلام: العبادة والابتلاء", text: "يعرض القرآن جانباً كبيراً من قصة مريم عليها السلام في سورة آل عمران وسورة مريم، من اصطفائها وعبادتها إلى حملها بعيسى عليه السلام وما واجهته من ابتلاء. يركز السيناريو على الآيات الموثقة ويتجنب إعادة بناء مشاهد لم يذكرها النص.", sourceLabel: "القرآن الكريم — آل عمران ومريم", sourceUrl: `${QURAN}/3`, additionalSources: [{ label: "سورة مريم", url: `${QURAN}/19` }] },
  { id: "curated-story-people-cave", sourceRef: { kind: "quran-range", surah: 18, fromAyah: 9, toAyah: 26 }, category: "story", title: "أصحاب الكهف: الثبات وحفظ الإيمان", text: "قصة أصحاب الكهف كما وردت في سورة الكهف تعرض مجموعة من الفتية الذين اعتزلوا قومهم حفاظاً على إيمانهم، ثم جاءت آيات الله بحفظهم وإظهار قصتهم. من المهم في الفيديو ألا نحدد أسماءهم أو عددهم أو تفاصيل حياتهم بما لم يثبته القرآن.", sourceLabel: "سورة الكهف — القرآن الكريم", sourceUrl: `${QURAN}/18` },
  { id: "curated-story-dhul-qarnayn", sourceRef: { kind: "quran-range", surah: 18, fromAyah: 83, toAyah: 98 }, category: "story", title: "ذو القرنين: القوة مع المسؤولية", text: "تعرض سورة الكهف رحلة ذي القرنين ومشاهد من تعامله مع أقوام مختلفين وبنائه السد. المادة مناسبة لفيديو وثائقي يوضح ما يقوله النص وما لا يقوله، خصوصاً أن هوية ذي القرنين التاريخية محل نقاش ولا ينبغي تقديم شخصية تاريخية بعينها كحقيقة قطعية دون دليل.", sourceLabel: "سورة الكهف — القرآن الكريم", sourceUrl: `${QURAN}/18` },
  { id: "curated-story-badr", category: "story", title: "بدر: يوم الفرقان في القرآن والسنة", text: "يرتبط حديث بدر بسورة الأنفال وبمواضع من آل عمران، وتوجد روايات صحيحة في كتب الحديث تتناول أحداثاً وفضائل متعلقة بالغزوة. السيناريو المقترح يفرق بين الآيات والأحاديث الصحيحة وبين التفاصيل العسكرية التي تحتاج إلى مرجع تاريخي مستقل.", sourceLabel: "القرآن الكريم — الأنفال وآل عمران", sourceUrl: `${QURAN}/8`, additionalSources: [{ label: "سورة آل عمران", url: `${QURAN}/3` }, { label: "صحيح البخاري — أبواب المغازي", url: `${SUNNAH}/bukhari` }] },
  { id: "curated-story-abu-bakr", category: "story", title: "أبو بكر الصديق رضي الله عنه: الثبات بعد وفاة النبي ﷺ", text: "تظهر مكانة أبي بكر رضي الله عنه في مواقف ثابتة من السنة، ومن أشهرها موقفه بعد وفاة النبي ﷺ حين ثبت الناس وذكرهم بأن العبادة لله الحي الذي لا يموت. هذا النوع من الفيديو يعتمد على الحديث الصحيح ويبتعد عن الخطب المنسوبة بلا تخريج.", sourceLabel: "صحيح البخاري — حديث 1241–1242", sourceUrl: `${SUNNAH}/bukhari:1241`, additionalSources: [{ label: "صحيح البخاري — فضائل الصحابة", url: `${SUNNAH}/bukhari/62` }] },
  { id: "curated-story-umar", category: "story", title: "عمر بن الخطاب رضي الله عنه: مواقف من السيرة", text: "تجمع المادة بين مواقف ثابتة من فضائل عمر رضي الله عنه وما ورد في صحيح البخاري، مع التنبيه إلى أن السيرة الشعبية قد تتضمن تفاصيل تحتاج إلى تخريج. الهدف هو إنتاج قصة قصيرة موثقة لا سيرة كاملة بلا مراجع.", sourceLabel: "صحيح البخاري — فضائل عمر بن الخطاب", sourceUrl: `${SUNNAH}/bukhari:3683` },
  { id: "curated-story-khalid", category: "story", title: "خالد بن الوليد رضي الله عنه: من خبر مؤتة إلى سيف الله", text: "وردت أخبار صحيحة عن خالد بن الوليد رضي الله عنه في صحيح البخاري، ومنها الحديث الذي يذكر حمله الراية في مؤتة بعد استشهاد زيد وجعفر وابن رواحة رضي الله عنهم. يركز الفيديو على الرواية الثابتة ولا يضيف أرقاماً عسكرية غير موثقة.", sourceLabel: "صحيح البخاري — حديث 3757", sourceUrl: `${SUNNAH}/bukhari:3757` },
];

/** Season one is editor-visible; the worker can continue future seasons from the same factory. */
export const CURATED_KIDS_STORY_SOURCES: CuratedVideoSource[] = Array.from(
  { length: KIDS_SERIES_EPISODES_PER_SEASON },
  (_, index) => {
    const episode = buildKidsSeriesEpisode(index + 1);
    return {
      id: episode.sourceId,
      factorySequence: index + 1,
      category: "story",
      title: episode.title,
      text: episode.text,
      sourceLabel: "قصة تربوية خيالية أصلية من ذِكر — ليست آية أو حديثًا أو واقعة تاريخية.",
      sourceUrl: `${ZIKR}/kids`,
      audience: "kids",
      seriesId: episode.seriesId,
      seriesTitle: episode.seriesTitle,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      episodeTitle: episode.episodeTitle,
      ageGroup: episode.ageGroup,
      learningObjective: episode.learningObjective,
      visualTheme: episode.visualTheme,
      generationMode: episode.generationMode,
      editorialNote: `موسم ${episode.seasonNumber} — الحلقة ${episode.episodeNumber}. ${episode.learningObjective}. قصة خيالية تعليمية لا تنسب نصًا دينيًا أو حدثًا تاريخيًا إلى مصدر.`,
    };
  },
);

/**
 * Adhkar that can be drawn on a card, which means the text IS the dhikr and nothing else.
 *
 * Until 15 Dec 2026 these entries carried an editorial paragraph instead: a sentence describing
 * the dhikr and then a note about what the video should do ("يقدم الفيديو العبارة مع عدد التكرار
 * ... مع تجنب تحويل الفضائل ..."). The card drew that note as if it were the dhikr, cut off
 * mid-sentence, and the mark gate passed it because the gate measures where marks are drawn and
 * says nothing about the words. See services/adhkar-card-text.ts for the guard that now refuses
 * that shape.
 *
 * `text` here is the dhikr phrase, taken from the entry's own reviewed title. The reference is
 * `sourceLabel` and is shown as the source line, so it is not repeated inside the text. Entries
 * whose title is a topic rather than a phrase are not renderable and live in
 * CURATED_ADHKAR_TOPICS below: writing a dhikr into them is editorial work against the reference,
 * not something a seeder should improvise.
 */
export const CURATED_ADHKAR_SOURCES: CuratedVideoSource[] = [
  // «سبحان الله وبحمده» مائة مرة موضعها الصباح والمساء جميعًا، لا الصباح وحده: مسلم ٢٦٩٢، «من قال
  // حين يصبح وحين يمسي: سبحان الله وبحمده مائة مرة». والمدونة تحملها في أذكار الصباح فقط، فكان
  // وقتُها المشتق من المدونة يمنعها من فتحة المساء بغير حق. الوسم هنا صريح لأنه يصحّح المدونة،
  // وليس لأن أحدًا أراد لها وقتًا آخر.
  { id: "curated-adhkar-subhanallah-100", category: "adhkar", timeOfDay: "any", title: "سبحان الله وبحمده — مائة مرة", text: "", corpus: { category: "morning", includes: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ" }, sourceLabel: "رياض الصالحين 1451 — رواه مسلم", sourceUrl: `${SUNNAH}/riyadussalihin:1451` },
  { id: "curated-adhkar-audhu-kalimat", category: "adhkar", title: "أعوذ بكلمات الله التامات من شر ما خلق", text: "", corpus: { category: "morning", includes: "بِكَلِمَاتِ اللَّهِ التَّامَّاتِ" }, sourceLabel: "حصن المسلم 97 — مع تخريج المصادر المذكورة فيه", sourceUrl: `${SUNNAH}/hisn:97` },
  { id: "curated-adhkar-bismillah-protection", category: "adhkar", timeOfDay: "any", title: "بسم الله الذي لا يضر مع اسمه شيء", text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم.", sourceLabel: "حصن المسلم 86 — تخريج أبي داود والترمذي وابن ماجه", sourceUrl: `${SUNNAH}/hisn:86` },
  { id: "curated-adhkar-tawhid-100", category: "adhkar", title: "لا إله إلا الله وحده لا شريك له", text: "", corpus: { category: "morning", includes: "وَحْدَهُ لَا شَرِيكَ لَهُ" }, sourceLabel: "حصن المسلم 93 — مع الإحالة إلى البخاري ومسلم", sourceUrl: `${SUNNAH}/hisn:93` },
  { id: "curated-adhkar-istighfar", category: "adhkar", title: "الاستغفار والتوبة", text: "", corpus: { category: "afterPrayer", includes: "أَسْتَغْفِرُ اللَّهَ" }, sourceLabel: "رياض الصالحين — كتاب الاستغفار", sourceUrl: `${SUNNAH}/riyadussalihin/19` },
  { id: "curated-adhkar-post-prayer", category: "adhkar", timeOfDay: "any", title: "سبحان الله والحمد لله والله أكبر بعد الصلاة", text: "سبحان الله، والحمد لله، والله أكبر — ثلاثاً وثلاثين بعد كل صلاة مكتوبة.", sourceLabel: "صحيح البخاري 843 — باب الذكر بعد الصلاة", sourceUrl: `${SUNNAH}/bukhari:843` },
  { id: "curated-adhkar-two-light-words", category: "adhkar", timeOfDay: "any", title: "كلمتان خفيفتان على اللسان", text: "سبحان الله وبحمده، سبحان الله العظيم.", sourceLabel: "رياض الصالحين 1408 — متفق عليه", sourceUrl: `${SUNNAH}/riyadussalihin:1408` },
  { id: "curated-adhkar-morning-evening", category: "adhkar", timeOfDay: "any", title: "سيد الاستغفار", text: "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك، وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك علي، وأبوء لك بذنبي، فاغفر لي، فإنه لا يغفر الذنوب إلا أنت.", sourceLabel: "صحيح البخاري 6306 — باب أفضل الاستغفار", sourceUrl: `${SUNNAH}/bukhari:6306` },
  { id: "curated-adhkar-dhikr-after-salah", category: "adhkar", timeOfDay: "any", title: "أستغفار ثلاثاً ثم: اللهم أنت السلام ومنك السلام", text: "أستغفر الله، أستغفر الله، أستغفر الله. اللهم أنت السلام ومنك السلام، تباركت يا ذا الجلال والإكرام.", sourceLabel: "صحيح مسلم 591 — باب استحباب الذكر بعد الصلاة", sourceUrl: `${SUNNAH}/muslim:591` },
  { id: "curated-adhkar-dhikr-without-exaggeration", category: "adhkar", timeOfDay: "any", title: "سبحان الله وبحمده عدد خلقه", text: "سبحان الله وبحمده، عدد خلقه، ورضا نفسه، وزنة عرشه، ومداد كلماته.", sourceLabel: "صحيح مسلم 2726 — باب التسبيح أول النهار وعند النوم", sourceUrl: `${SUNNAH}/muslim:2726` },
  { id: "curated-adhkar-counts", category: "adhkar", timeOfDay: "any", title: "لا حول ولا قوة إلا بالله", text: "لا حول ولا قوة إلا بالله.", sourceLabel: "صحيح البخاري 6384 — كنز من كنوز الجنة", sourceUrl: `${SUNNAH}/bukhari:6384` },
  // The pool could not fill an adhkar slot on its own. On 2026-12-26 both adhkar slots were left
  // empty with "3 eligible dhikr are shorter than the 25s media-gate floor": every curated dhikr
  // already had a film, and the ones left were too short to become a film the gate would accept.
  // Only Sayyid al-Istighfar clears that floor in a single pass; the other ten are 20 to 118
  // characters and cannot, whatever the renderer does.
  //
  // Both dhikr below were already in the bundled adhkar data and were simply never curated as video
  // sources. Each clears the floor in one pass at the estimator's 11 characters a second: 443
  // characters (40.3s) and 342 characters (31.1s). No new text, no lower floor, no repetition - the
  // pool was missing the two longest dhikr the site already publishes.
  {
    id: "curated-adhkar-morning-kingdom",
    category: "adhkar",
    title: "أصبحنا وأصبح الملك لله",
    text: "",
    corpus: { category: "morning", includes: "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ" },
    sourceLabel: "حصن المسلم 77 — مع تخريج المصادر المذكورة فيه",
    sourceUrl: `${SUNNAH}/hisn:78`,
  },
  {
    id: "curated-adhkar-wellbeing",
    category: "adhkar",
    timeOfDay: "any",
    title: "اللهم إني أسألك العفو والعافية",
    text: "",
    corpus: { category: "evening", includes: "العَفْوَ وَالعافِيةَ" },
    sourceLabel: "حصن المسلم 84 — مع تخريج المصادر المذكورة فيه",
    sourceUrl: `${SUNNAH}/hisn:85`,
  },
];

/**
 * Six adhkar entries used to live here as editorial topics - paragraphs about a video rather than
 * the dhikr itself. Each one now carries the dhikr, verbatim from its reference, in
 * `CURATED_ADHKAR_SOURCES` above. The paragraphs are not lost: they are in
 * `adhkar-editorial-briefs.ts`, which is a refusal reference for the eligibility guard and never
 * a source to render from.
 */

// #542 converts the same eleven entries to `sourceRef` pointers into the hadith table. Those are
// not taken: for these entries the dhikr text was rewritten and approved as the text itself, read
// through `corpus`, and a sourceRef here would silently replace an approved card text with a
// database row's wording. The corpus pointer is the reference for these entries; `sourceRef` is
// what the entries converted to a hadith, ayah, span or dua use.
export const CURATED_GENERAL_MESSAGES: CuratedVideoSource[] = [
  { id: "curated-message-prayer", sourceRef: { kind: "quran", surah: 20, ayah: 14 }, category: "other", title: "الصلاة: موعد يتكرر كل يوم", text: "الصلاة ليست مجرد تنبيه على الهاتف؛ هي نقاط توقف تعيد ترتيب اليوم. ضع لكل صلاة مساحة قصيرة للاستعداد والهدوء، وأغلق المشتتات قدر الإمكان، واجعل التنبيه بداية للتهيؤ لا نهاية له.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-quran", sourceRef: { kind: "hadith", id: "a2658728-2ff3-4231-bca8-d506faffa11b" }, category: "other", title: "ورد القرآن: القليل المستمر", text: "بدلاً من انتظار وقت طويل لقراءة القرآن، ابدأ بورد ثابت يناسب يومك ثم زد تدريجياً. الاستمرارية أهم من تصميم خطة مثالية لا تستطيع المحافظة عليها، ويمكن تقسيم الورد بين الصلوات أو أوقات الهدوء.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-dhikr", sourceRef: { kind: "quran", surah: 2, ayah: 152 }, category: "other", title: "اجعل الذكر قريباً منك", text: "استخدم الأذكار كجزء من روتينك اليومي: في الصباح، بعد الصلاة، أثناء الانتظار، وقبل النوم. اختر نصوصاً موثقة من مكتبة ذِكر، وإذا وجدت عبارة منسوبة إلى حديث فراجع مصدرها قبل نشرها.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-family", sourceRef: { kind: "quran", surah: 20, ayah: 132 }, category: "other", title: "عبادة الأسرة تبدأ بالعادات الصغيرة", text: "بدلاً من تحويل التربية الدينية إلى محاضرة طويلة، اصنع عادة مشتركة قصيرة: قراءة آية، سؤال عن معنى، ذكر بعد الصلاة، أو قصة موثقة قبل النوم. الهدف هو بناء بيئة مستمرة لا ضغط مؤقت.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-children", sourceRef: { kind: "quran", surah: 31, ayah: 17 }, category: "other", title: "تعليم الأطفال بلا تعقيد", text: "ابدأ مع الطفل من المعنى والسلوك قبل كثرة المصطلحات: الصدق، الأمانة، الرحمة، احترام الوالدين، والمحافظة على الصلاة. استخدم القصص الموثقة كمدخل، ووضح للطفل عندما تكون القصة شرحاً تعليمياً لا نصاً حرفياً.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-tawbah", sourceRef: { kind: "quran", surah: 66, ayah: 8 }, category: "other", title: "التوبة ليست كلمة عابرة", text: "عندما يخطئ الإنسان، لا تجعل الندم نهاية الطريق. حوّل التوبة إلى خطوات: الاعتراف بالخطأ، ترك سببه، إصلاح ما يمكن إصلاحه، ثم بناء عادة جديدة تقلل تكرار الخطأ.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-gratitude", sourceRef: { kind: "quran", surah: 14, ayah: 7 }, category: "other", title: "الشكر عادة يومية", text: "اكتب كل يوم نعمة واحدة لاحظتها، ثم اسأل نفسك كيف يمكن تحويل الشكر إلى عمل. بهذه الطريقة يصبح الامتنان سلوكاً عملياً لا مجرد عبارة متكررة، مع الحفاظ على نسبة النصوص الدينية إلى مصادرها الأصلية.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-anger", sourceRef: { kind: "quran", surah: 3, ayah: 134 }, category: "other", title: "قبل أن ترد وأنت غاضب", text: "خذ مسافة قصيرة قبل الرد، وأعد قراءة رسالتك كأن شخصاً آخر كتبها. إن كان الموقف يحتاج اعتذاراً فاعتذر، وإن كان يحتاج وقتاً فاطلبه، ولا تستخدم نصاً دينياً لإثبات رأي شخصي بلا مصدر.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-neighbor", sourceRef: { kind: "quran", surah: 4, ayah: 36 }, category: "other", title: "الإيمان يظهر في المعاملة", text: "العبادة اليومية لا تنفصل عن طريقة التعامل مع الناس. في العمل والبيت والطريق، اجعل الصدق والعدل والرحمة معايير عملية، ولا تجعل التدين مجرد محتوى تشاهده ثم تنتهي علاقته بسلوكك.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-time", sourceRef: { kind: "hadith", id: "7ead7f18-fa7d-44cd-b4cb-7b6ca252e460" }, category: "other", title: "الوقت أمانة عملية", text: "قسم يومك إلى فترات واضحة للعبادة والعمل والراحة والأسرة. لا تحتاج إلى تطبيق عشرات العادات في يوم واحد؛ اختر عادة واحدة قابلة للاستمرار، ثم راقبها أسبوعاً قبل إضافة عادة جديدة.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-source-check", sourceRef: { kind: "quran", surah: 49, ayah: 6 }, category: "other", title: "تحقق قبل أن تنشر", text: "إذا وصلتك عبارة تقول إنها حديث أو آية، لا تنشرها فوراً. ابحث عن النص في مصدر موثوق، راجع المرجع والدرجة إن كانت حديثاً، وإذا لم تجد نسبة صحيحة فقدمها ككلام عام أو اتركها دون نشر.", sourceLabel: "سياسة التوثيق التحريرية في ذِكر", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  { id: "curated-message-balanced-learning", sourceRef: { kind: "quran", surah: 17, ayah: 106 }, category: "other", title: "تعلم بتدرج", text: "اجمع بين القراءة والاستماع والتطبيق. اقرأ النص الأصلي عندما يكون متاحاً، ثم استخدم الشرح لفهم السياق، واكتب سؤالاً واضحاً عند وجود مسألة تحتاج إلى عالم أو مختص بدلاً من تحويل مقطع قصير إلى فتوى.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة غير منسوبة إلى نص ديني." },
  // The card general-digital-worship was seeded on 2026-12-20 with no script, and this is the one card
  // of the seven whose subject had no entry in any pool. The verse is the card's own: its source list
  // names طه ١٤ and its article (content/articles/digital-discipline-and-worship.json) reads المنافقون ٩
  // as the verse about being diverted from the remembrance of Allah, which is the claim this film makes
  // about the phone. ٩ is the ayah the article itself quotes, so nothing here is chosen for the film and
  // then dressed as a citation; the advice is our own prose and is not attributed to the verse.
  { id: "curated-message-digital-worship", sourceRef: { kind: "quran", surah: 63, ayah: 9 }, category: "other", title: "التقنية خادمة للعبادة", text: "اجعل الهاتف خادماً لعبادتك لا شريكاً لها: أخفِ التطبيقات التي تطيل التمرير، وأبقِ المصحف والذكر في شاشة واحدة قريبة، وشغّل وضع عدم الإزعاج في الصلاة ووقت الورد، وحدّد وقتاً للتصفح بدل أن يكون الجهاز مفتوحاً طوال اليوم. الهدف أن يوصلك التنبيه إلى الطاعة لا أن يسحبك عنها.", sourceLabel: "مادة تحريرية من ذِكر — ليست آية ولا حديثاً", sourceUrl: `${ZIKR}/about`, editorialNote: "رسالة عامة: النص المُتلى آية المنافقون ٩، والاقتراحات العملية مادة تحريرية." },
];

/**
 * The Friday supplications.
 *
 * They are not editorial prose and this comment used to say they were, which is how two entries came to
 * describe themselves as «دعاء عام بصياغة تحريرية… غير منسوب إلى حديث» while pointing at rows in the duas
 * library that are Quran: آل عمران ٨ for the one asking mercy and إبراهيم ٤٠ for the one asking
 * acceptance. A record whose description is of something other than what it points at is the defect this
 * project keeps finding, so each entry now describes the row it resolves to, and `textAr` is a production
 * brief - the narration is read from the row, never from this file.
 */
export const EDITORIAL_FRIDAY_DUAS = [
  { id: "editorial-friday-dua-mercy", sourceRef: { kind: "dua", id: "52f49160-9b6c-4484-9206-3b387f77f967" }, slug: "friday-dua-mercy", titleAr: "دعاء الجمعة: الثبات والرحمة", textAr: "مقطع الجمعة يقرأ الدعاء القرآني من الآية ٨ من سورة آل عمران: ﴿رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً إِنَّكَ أَنتَ الْوَهَّابُ﴾. النص يُقرأ من صف الدعاء في المكتبة (zikr-dua-quran-003008) ولا يُكتب هنا.", occasionAr: "دعاء قرآني من سورة آل عمران يُقال في يوم الجمعة؛ النص من الآية ٨ كما هو في المصحف.", sourceAr: "القرآن الكريم — آل عمران ٨" },
  { id: "editorial-friday-dua-acceptance", sourceRef: { kind: "dua", id: "6efa6bd8-ca1e-4f83-92db-ec5d08bfad1d" }, slug: "friday-dua-acceptance", titleAr: "دعاء الجمعة: إقامة الصلاة والقبول", textAr: "مقطع الجمعة يقرأ الدعاء القرآني من الآية ٤٠ من سورة إبراهيم: ﴿رَبِّ ٱجْعَلْنِى مُقِيمَ ٱلصَّلَوٰةِ وَمِن ذُرِّيَّتِى رَبَّنَا وَتَقَبَّلْ دُعَآءِ﴾. النص يُقرأ من صف الدعاء في المكتبة (zikr-dua-quran-014040) ولا يُكتب هنا.", occasionAr: "دعاء قرآني من سورة إبراهيم يُقال في يوم الجمعة؛ النص من الآية ٤٠ كما هو في المصحف.", sourceAr: "القرآن الكريم — إبراهيم ٤٠" },
] as const;

/**
 * The two Friday duas used to narrate their own editorial prose, which by its own source field is not
 * attributed to anything. Each now points at a row in the duas library, and the row names the narration it
 * comes from: آل عمران 8 for the one asking mercy ("وهب لنا من لدنك رحمة"), and إبراهيم 40 for the one
 * asking acceptance ("ربنا وتقبل دعاء"). A dua with no source is the same defect as a dhikr with no source.
 */
export const CURATED_DUA_SOURCES: CuratedVideoSource[] = EDITORIAL_FRIDAY_DUAS.map((item) => ({
  id: item.id,
  sourceRef: item.sourceRef,
  category: "dua",
  title: item.titleAr,
  text: item.textAr,
  sourceLabel: item.sourceAr,
  sourceUrl: `${ZIKR}/adhkar`,
  editorialNote: item.occasionAr,
}));

export const CURATED_VIDEO_SOURCES: CuratedVideoSource[] = [...CURATED_STORY_SOURCES, ...CURATED_DUA_SOURCES, ...CURATED_KIDS_STORY_SOURCES, ...CURATED_ADHKAR_SOURCES, ...CURATED_GENERAL_MESSAGES];

/** The corpus item an entry points at, or a loud failure naming what was looked for. */
export function resolveAdhkarCorpusItem(ref: { category: AdhkarCategoryKey; includes: string }): AdhkarItem {
  const items = adhkarData[ref.category]?.items ?? [];
  const hit = items.find((item) => item.text.includes(ref.includes));
  if (!hit) {
    throw new Error(
      "adhkar corpus: no item in the " + ref.category + " category contains \"" + ref.includes +
        "\". The curated entry points at a phrase the corpus no longer has, so its card text cannot " +
        "be read. Fix the reference or write the phrase into the entry; do not guess the wording.",
    );
  }
  return hit;
}

/** Which corpus categories hold this phrase, so timeOfDay is read rather than declared. */
export function adhkarCorpusCategories(needle: string): AdhkarCategoryKey[] {
  return (Object.keys(adhkarData) as AdhkarCategoryKey[]).filter((key) =>
    (adhkarData[key]?.items ?? []).some((item) => item.text.includes(needle)),
  );
}

/**
 * An entry with its card text resolved.
 *
 * A corpus-backed entry takes its text, reference and time of day from the corpus; an entry
 * without one keeps what it declares. Either way the caller gets one shape, and a broken corpus
 * reference throws here rather than drawing the wrong words.
 */
export function resolveAdhkarEntry<T>(entry: T): T {
  const candidate = entry as CuratedVideoSource;
  if (!candidate.corpus) return entry;
  const item = resolveAdhkarCorpusItem(candidate.corpus);
  const categories = adhkarCorpusCategories(candidate.corpus.includes);
  const derived: "morning" | "evening" | "any" = candidate.timeOfDay
    ?? (categories.includes("morning") && categories.includes("evening")
      ? "any"
      : categories.includes("morning")
        ? "morning"
        : categories.includes("evening")
          ? "evening"
          : "any");
  return {
    ...candidate,
    text: item.text,
    timeOfDay: derived,
    sourceLabel: item.source ?? candidate.sourceLabel,
    sourceUrl: item.sourceUrl ?? candidate.sourceUrl,
  } as T;
}

export function listCuratedVideoSources(category: VideoSourceCategory | "other") {
  return CURATED_VIDEO_SOURCES.filter(item => item.category === category);
}

/**
 * The adhkar sources a slot may use, in the order the rotation offers them.
 *
 * The rotation alone is time-blind, which is how a morning request (adhkar-morning:11) came to
 * carry an entry whose text opened "من أذكار المساء". A slot with no eligible source fails
 * rather than falling back to whatever is first in the pool.
 *
 * The list, not only its first entry, because a dhikr that already has a film must not be filmed
 * again under a new day's key: the seeder walks this order and takes the first dhikr with no film.
 * One rotation, so the walk and the pick cannot disagree about which dhikr a slot starts on.
 */
export function adhkarSlotCandidates(
  // Typed loosely on purpose: callers pass either the DB rows (VideoSource) or the curated
  // entries, and only the optional timeOfDay is read here. A structural parameter type made the
  // union of those two arrays fail to assign at the call site.
  pool: readonly unknown[],
  day: number,
  slot: number,
  timeOfDay: "morning" | "evening" | "general",
): number[] {
  const eligible = pool
    .map((item, index) => ({ item: item as { timeOfDay?: "morning" | "evening" | "any" }, index }))
    .filter(({ item }) => {
      // The time a dhikr belongs to comes from its own text and its identity, not only from the tag
      // stored beside it. Four "any" tags belonged to named times and are corrected in
      // adhkar-time-of-day.ts; the any-hour forms are marked there for the same recorded reason.
      const when = adhkarTimeOfDayFor(item as { id?: unknown; text?: unknown; timeOfDay?: string | null });
      return when === "any" || timeOfDay === "general" || when === timeOfDay;
    });
  if (!eligible.length) {
    throw new Error(
      "No adhkar source is eligible for a " + timeOfDay + " slot. Add one with timeOfDay " +
        timeOfDay + " (or \"any\") before seeding; do not fall back to an unrelated dhikr.",
    );
  }
  const length = eligible.length;
  // A negative day or slot must not index out of the array: the rotation is a position, not an offset.
  const start = (((day * 16 + slot) % length) + length) % length;
  return eligible.map((_, offset) => eligible[(start + offset) % length].index);
}

/** Pick an adhkar source for a slot: the head of the rotation. */
export function pickAdhkarSlotIndex(
  pool: readonly unknown[],
  day: number,
  slot: number,
  timeOfDay: "morning" | "evening" | "general",
): number {
  return adhkarSlotCandidates(pool, day, slot, timeOfDay)[0];
}

export function resolveCuratedVideoSource(id: string) {
  return CURATED_VIDEO_SOURCES.find(item => item.id === id) ?? null;
}

/**
 * A story entry is usable only if its prose was read against the span it names.
 *
 * This is the structural half of the 2026-12-18 defect: `curated-story-musa` carried a production brief
 * in its `text` field, the machinery faithfully copied the brief into the request, and a twenty-four
 * second film read our own notes about the film aloud. Every gate compared the narration to its source
 * and found a perfect match, because the source was the brief.
 *
 * The rule is a REQUIREMENT ON THE ENTRY rather than a check on the film: name the span, say when it was
 * read, say who read it. An entry without that mark cannot be used, so the next person adding a story has
 * to do what was done here instead of inheriting the assumption that somebody already had.
 */
export function validateStoryEntryForUse(entry: CuratedVideoSource): { ok: boolean; reason?: string } {
  if (entry.category !== "story") return { ok: true };
  const mark = entry.reviewedAgainstRange;
  if (!mark) {
    return {
      ok: false,
      reason: `the story entry «${entry.id}» has no reviewedAgainstRange mark, so nothing shows its prose was read against the verses it narrates`,
    };
  }
  if (!Number.isFinite(mark.fromAyah) || !Number.isFinite(mark.toAyah) || mark.toAyah < mark.fromAyah) {
    return { ok: false, reason: `the story entry «${entry.id}» names a span that is not a span: ${mark.fromAyah}-${mark.toAyah}` };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(mark.reviewedAt) || Number.isNaN(Date.parse(mark.reviewedAt))) {
    return { ok: false, reason: `the story entry «${entry.id}» carries a review date that is not a date: ${mark.reviewedAt}` };
  }
  if (!mark.reviewer.trim()) {
    return { ok: false, reason: `the story entry «${entry.id}» was reviewed by nobody named` };
  }
  // A brief is still a brief whatever the mark says. This is the positive check the entry needs in
  // addition to the mark, because a mark can be copied as easily as a text.
  const text = String(entry.text ?? "").trim();
  if (text.length < 120) {
    return { ok: false, reason: `the story entry «${entry.id}» narrates ${text.length} characters, which is a caption rather than a story` };
  }
  if (/(يصلح|يفرق|نحتاج|المقترح|سيناريو|مناسب ل|السيناريو)/u.test(text)) {
    return { ok: false, reason: `the story entry «${entry.id}» still reads like a production brief: it talks about making the film rather than telling the story` };
  }
  return { ok: true };
}
