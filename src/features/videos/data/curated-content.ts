import type { VideoSource, VideoSourceCategory } from "@/features/videos/services/video-sources";
import { getServerEnv } from "@/lib/env";
import { buildKidsSeriesEpisode, KIDS_SERIES_EPISODES_PER_SEASON } from "./kids-story-factory";

export type CuratedVideoSource = Omit<VideoSource, "category"> & {
  category: VideoSourceCategory | "other";
  editorialNote?: string;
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
};

const QURAN = "https://quran.com";
const SUNNAH = "https://sunnah.com";
const ZIKR = getServerEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");

/**
 * Each story points at the span of the surah it actually tells, read against the surah and confirmed at
 * both ends before the ref was written: يوسف 12:4 (the dream) to 12:100 (its fulfilment), موسى 28:3
 * ("نتلو عليك من نبأ موسى") to 28:46 ("وما كنت بجانب الطور"), نوح 11:25 (the sending) to 11:48 (the
 * landing), أيوب 21:83-84, مريم 3:35 (the vow of her mother) to 3:47 (the annunciation), الكهف 18:9-26,
 * ذو القرنين 18:83 (the question) to 18:98 (the dam).
 *
 * Three entries still carry no ref, and each for its own reason rather than by omission:
 * إبراهيم draws on البقرة والأنعام ومريم وإبراهيم at once, and بدر on الأنفال وآل عمران plus hadith, so
 * neither has one span that is the story rather than a slice of it; and أبو بكر وعمر وخالد are hadith
 * stories whose rows (البخاري 1241, 3683, 3757) have not been matched and read yet.
 *
 * A span is the honest shape for a story, and its length is a real consequence: يوسف 4-100 is 97 verses
 * of narration, which no single template slot holds. Splitting a span into episodes is the next question,
 * not something to solve by quietly narrowing the range.
 */
export const CURATED_STORY_SOURCES: CuratedVideoSource[] = [
  { id: "curated-story-musa", sourceRef: { kind: "quran-range", surah: 28, fromAyah: 3, toAyah: 46 }, category: "story", title: "موسى عليه السلام: من الخوف إلى الرسالة", text: "قصة موسى عليه السلام تمتد في القرآن عبر مشاهد متتابعة: حماية الطفل، الخروج إلى مدين، النداء عند الطور، مواجهة فرعون، ثم النجاة ببني إسرائيل. يصلح النص لفيديو وثائقي يفرق بين ما ورد في القرآن وما يروى في القصص الشعبية، ويجعل الآيات هي المرجع الأول.", sourceLabel: "القرآن الكريم — القصص وطه والشعراء", sourceUrl: `${QURAN}/28`, additionalSources: [{ label: "سورة طه", url: `${QURAN}/20` }, { label: "سورة الشعراء", url: `${QURAN}/26` }] },
  { id: "curated-story-yusuf", sourceRef: { kind: "quran-range", surah: 12, fromAyah: 4, toAyah: 100 }, category: "story", title: "يوسف عليه السلام: الصبر وحسن العاقبة", text: "تقدم سورة يوسف قصة مترابطة عن الابتلاء والفراق والسجن ثم التمكين، مع التركيز على الصبر والعفة والعفو. المادة تصلح لفيديو طويل يقسم الرحلة إلى مراحل واضحة، ويؤكد أن التفاصيل المعتمدة هي ما جاء في القرآن، أما الإضافات المشهورة خارج النص فتحتاج إلى توثيق مستقل.", sourceLabel: "سورة يوسف — القرآن الكريم", sourceUrl: `${QURAN}/12` },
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

export const CURATED_ADHKAR_SOURCES: CuratedVideoSource[] = [
  { id: "curated-adhkar-subhanallah-100", sourceRef: { kind: "hadith", id: "766d2f3f-12d9-4b56-917e-adf6ce5a94f3" }, category: "adhkar", title: "سبحان الله وبحمده — مائة مرة", text: "ذكر مأثور يمكن تقديمه في فيديو هادئ للصباح والمساء: سبحان الله وبحمده. ثبت في رياض الصالحين نقلاً عن صحيح مسلم فضل قوله مائة مرة في الصباح والمساء، ويجب عرض العدد والمرجع كما هما دون إضافة وعود غير ثابتة.", sourceLabel: "رياض الصالحين 1451 — رواه مسلم", sourceUrl: `${SUNNAH}/riyadussalihin:1451` },
  { id: "curated-adhkar-audhu-kalimat", sourceRef: { kind: "hadith", id: "24975bc5-d5bc-40fc-b54f-e3c63b6d8058" }, category: "adhkar", title: "أعوذ بكلمات الله التامات من شر ما خلق", text: "من أذكار المساء المشهورة الثابتة: أعوذ بكلمات الله التامات من شر ما خلق. يقدم الفيديو العبارة مع عدد التكرار والمرجع بوضوح، مع تجنب تحويل الفضائل الواردة في الحديث إلى وعود دنيوية عامة.", sourceLabel: "حصن المسلم 97 — مع تخريج المصادر المذكورة فيه", sourceUrl: `${SUNNAH}/hisn:97` },
  { id: "curated-adhkar-bismillah-protection", sourceRef: { kind: "hadith", id: "3320b249-54b5-4da9-bd71-0d1c18f57ada" }, category: "adhkar", title: "بسم الله الذي لا يضر مع اسمه شيء", text: "ذكر الصباح والمساء الذي يبدأ ببسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم. يمكن عرضه في بطاقة صوتية قصيرة مع بيان أنه يقال ثلاث مرات وفق المرجع المذكور.", sourceLabel: "حصن المسلم 86 — تخريج أبي داود والترمذي وابن ماجه", sourceUrl: `${SUNNAH}/hisn:86` },
  { id: "curated-adhkar-tawhid-100", sourceRef: { kind: "hadith", id: "5ac1cb55-b4f7-4eb3-ab60-22022faf1718" }, category: "adhkar", title: "لا إله إلا الله وحده لا شريك له", text: "من أذكار التوحيد التي وردت في السنة قول: لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير. يذكر الفيديو العدد المروي في المصدر، ويعرض الفضل بصياغة منضبطة من الحديث نفسه.", sourceLabel: "حصن المسلم 93 — مع الإحالة إلى البخاري ومسلم", sourceUrl: `${SUNNAH}/hisn:93` },
  { id: "curated-adhkar-post-prayer", sourceRef: { kind: "hadith", id: "053cc371-891a-5834-929b-647e820fe07a" }, category: "adhkar", title: "التسبيح والتحميد والتكبير بعد الصلاة", text: "يمكن تحويل ذكر ما بعد الصلاة إلى مقطع صوتي تعليمي يذكّر المستخدم بالتسبيح والتحميد والتكبير بعد الفريضة. المرجع يذكر صيغاً وعدداً محدداً، لذلك لا ينبغي دمج صيغ مختلفة في بطاقة واحدة دون بيان الرواية.", sourceLabel: "صحيح البخاري 843 — كتاب الأذان", sourceUrl: `${SUNNAH}/bukhari:843` },
  { id: "curated-adhkar-two-light-words", sourceRef: { kind: "hadith", id: "643428af-54e5-4b33-aa7c-8e5b395365fc" }, category: "adhkar", title: "كلمتان خفيفتان على اللسان", text: "سبحان الله وبحمده، سبحان الله العظيم: ذكر قصير يصلح لمقطع لا يتجاوز دقيقة، مع شرح أن الحديث وصف الكلمتين بفضائل عظيمة. الأفضل إبقاء الفيديو على النص الثابت وعدم إضافة أرقام أو نتائج لم ترد في المصدر.", sourceLabel: "رياض الصالحين 1408 — متفق عليه", sourceUrl: `${SUNNAH}/riyadussalihin/15/3` },
  { id: "curated-adhkar-istighfar", sourceRef: { kind: "hadith", id: "72506392-79e2-4791-b848-b64e94661169" }, category: "adhkar", title: "الاستغفار والتوبة", text: "مادة قصيرة عن ملازمة الاستغفار والتوبة، مع التفريق بين نصوص الاستغفار الثابتة وبين الأدعية العامة التي يصوغها المستخدم لنفسه. يمكن جعل الفيديو تذكيراً عملياً لا فتوى ولا وعداً بنتيجة محددة.", sourceLabel: "رياض الصالحين — كتاب الاستغفار", sourceUrl: `${SUNNAH}/riyadussalihin/19` },
  { id: "curated-adhkar-morning-evening", category: "adhkar", title: "ورد الصباح والمساء", text: "فيديو تجميعي يشرح فكرة ورد الصباح والمساء ويقسمه إلى وحدات: التوحيد، الاستعاذة، التسبيح، والاستغفار. كل ذكر يجب أن يحتفظ بمرجعه وعدده الخاص به، ولا يصح دمج الفضائل بين أحاديث مختلفة.", sourceLabel: "رياض الصالحين — كتاب الذكر", sourceUrl: `${SUNNAH}/riyadussalihin/15` },
  { id: "curated-adhkar-dhikr-after-salah", sourceRef: { kind: "hadith", id: "c6693c4f-9cf1-4462-803a-23543f1b415f" }, category: "adhkar", title: "ذكر الله بعد الصلاة", text: "تذكير صوتي هادئ بعد الصلاة يوجه المستخدم إلى المحافظة على الأذكار الثابتة بعد الفريضة. يفضل في الفيديو إظهار المرجع والعدد، مع إتاحة خيار الإيقاف أو التكرار دون ادعاء أن التسجيل نفسه عبادة مستقلة.", sourceLabel: "صحيح البخاري — كتاب الأذان", sourceUrl: `${SUNNAH}/bukhari/10` },
  { id: "curated-adhkar-dhikr-without-exaggeration", category: "adhkar", title: "الذكر الصحيح بلا مبالغات", text: "مقطع توعوي يشرح للمستخدم أن الذكر الثابت شيء، والعبارات المنتشرة المنسوبة إلى السنة شيء آخر. كل بطاقة في ذِكر يجب أن تذكر المصدر أو تصف نفسها صراحة بأنها دعاء عام غير منسوب.", sourceLabel: "منهج توثيق ذِكر + أبواب الذكر في كتب السنة", sourceUrl: `${SUNNAH}/riyadussalihin/15` },
  { id: "curated-adhkar-counts", category: "adhkar", title: "لماذا يظهر العدد بجوار الذكر؟", text: "العدد في واجهة الأذكار ليس رقماً تجميلياً؛ إذا ورد في الرواية عدد محدد يظهر كما هو، وإذا لم يثبت عدد فلا نخترع عدداً. هذه القاعدة تمنع الخلط بين السنة والتصميم التعليمي.", sourceLabel: "سياسة التوثيق التحريرية في ذِكر", sourceUrl: `${ZIKR}/about` },
];

/**
 * Nine messages now narrate a verse and keep the advice in the caption. Each verse was read from the corpus
 * before its ref was written, and two carry a caution the caption has to keep:
 *
 * - 4:36 covers parents, kin, orphans, the needy, the neighbour near and far, the companion and the
 *   traveller in one breath. The narration is the whole verse, so the caption names the verse rather than
 *   saying it is about neighbours.
 * - 49:6 is about news brought by a wrongdoer, not about publishing in general. The advice fits the verse;
 *   the caption must not widen what the verse is about.
 *
 * Three needed a different anchor than the verse the line first suggested, and each was found by reading
 * the candidate before writing it:
 * - ورد القرآن asks for a small, steady portion. 73:4 is about reciting deliberately (ترتيل), not about
 *   constancy, so the anchor is the hadith «أحب الأعمال إلى الله أدومها وإن قل» (صحيح مسلم، 1830).
 * - الوقت أمانة: سورة العصر is about faith and good work, not about time as a trust. The anchor is «نعمتان
 *   مغبون فيهما كثير من الناس: الصحة والفراغ» (صحيح البخاري، 6412).
 * - التوبة: 24:31 ends with «وتوبوا إلى الله جميعًا» but the verse is about modesty, so the anchor is 66:8
 *   «توبوا إلى الله توبة نصوحًا», which says it plainly.
 *
 * Only the two Friday duas still refuse: they are editorial prose by their own admission, and replacing
 * them with a fixed dua means naming the narration it comes from, which needs a duas row with a source.
 */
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
];

/** Editorial Friday supplications. These are general duas written in-house and are never
 *  attributed to a hadith; the Friday video program and the curated source registry both read
 *  this one definition so the resolved source text always matches the rendered narration. */
export const EDITORIAL_FRIDAY_DUAS = [
  { id: "editorial-friday-dua-mercy", sourceRef: { kind: "dua", id: "52f49160-9b6c-4484-9206-3b387f77f967" }, slug: "friday-dua-mercy", titleAr: "دعاء الجمعة بالرحمة والمغفرة", textAr: "اللهم في يوم الجمعة ارحمنا واغفر لنا، واهدنا لما تحب وترضى، واجعل هذا اليوم سكينةً وخيرًا وبركةً لنا ولأهلنا.", occasionAr: "دعاء عام بصياغة تحريرية مناسبة ليوم الجمعة، غير منسوب إلى حديث.", sourceAr: "دعاء عام غير منسوب إلى حديث — صياغة تحريرية من ذِكر" },
  { id: "editorial-friday-dua-acceptance", sourceRef: { kind: "dua", id: "6efa6bd8-ca1e-4f83-92db-ec5d08bfad1d" }, slug: "friday-dua-acceptance", titleAr: "دعاء الجمعة بالقبول والتوفيق", textAr: "اللهم في يوم الجمعة تقبل دعاءنا، وأصلح قلوبنا، وبارك في أعمالنا، وارزقنا نفعًا وخيرًا، واغفر لنا ولوالدينا.", occasionAr: "دعاء عام بصياغة تحريرية مناسبة ليوم الجمعة، غير منسوب إلى حديث.", sourceAr: "دعاء عام غير منسوب إلى حديث — صياغة تحريرية من ذِكر" },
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

export function listCuratedVideoSources(category: VideoSourceCategory | "other") {
  return CURATED_VIDEO_SOURCES.filter(item => item.category === category);
}

export function resolveCuratedVideoSource(id: string) {
  return CURATED_VIDEO_SOURCES.find(item => item.id === id) ?? null;
}
