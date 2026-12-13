/**
 * السيرة النبوية: ٢٢ مرحلة من المولد للوفاة، مقسومة مكة والمدينة.
 *
 * المصدر النصي هو سيرة ابن هشام (ت ٢١٨هـ) وهي ملك عام، والنسخة المكتوبة اللي
 * بيتنقل منها النص منشورة على ويكي مصدر برخصة CC BY-SA 4.0، فالنقل مجاني
 * بشرط ذكر المصدر، والمشتق يفضل بنفس الرخصة. النص الكامل بيتنقل مرحلة مرحلة،
 * واللي على الصفحة دلوقتي ملخّص تحريري لكل مرحلة مع مصدرها.
 */

export type SeerahEra = "mecca" | "medina";

export type SeerahStage = {
  slug: string;
  order: number;
  era: SeerahEra;
  title: string;
  /**
   * The stage title in English, alongside the Arabic rather than instead of it. A stage
   * with no English yet falls back to the Arabic title, so the Arabic page never changes.
   */
  title_en?: string;
  /** A short period label, in the coarsest terms that are not disputed. */
  period: string;
  /** The period label in English, alongside the Arabic. */
  period_en?: string;
  /** Two or three sentences of editorial summary. */
  summary: string;
  /** The editorial summary in English, alongside the Arabic. */
  summary_en?: string;
  /** Ayat that meet this stage, where the link is well established. */
  ayahs?: { surah: number; from: number; to: number; note: string }[];
  /** Where the stage sits in the printed book, by chapter title from the source index. */
  locator?: string;
  /** Battles already on the site that belong to this stage, by their live slug. */
  battles?: { slug: string; name: string }[];
};

export const SEERAH_SOURCE = {
  work: "السيرة النبوية لابن هشام",
  author: "عبد الملك بن هشام (ت ٢١٨هـ)",
  license: "ملك عام، والنسخة المكتوبة من ويكي مصدر برخصة CC BY-SA 4.0",
  note: "الملخّص تحريري من غير نقل حرفي، ونقل النص الكامل لابن هشام مرحلة مرحلة لسه شغل جاي.",
} as const;

export const SEERAH_ERAS: {
  id: SeerahEra;
  title: string;
  subtitle: string;
  /** The same two labels in English, for the English page's index. */
  title_en: string;
  subtitle_en: string;
}[] = [
  {
    id: "mecca",
    title: "المرحلة المكية",
    subtitle: "من الميلاد إلى الإسراء، ١١ مرحلة",
    title_en: "The Meccan period",
    subtitle_en: "From the birth to the night journey, eleven stages",
  },
  {
    id: "medina",
    title: "المرحلة المدنية",
    subtitle: "من بيعة العقبة إلى الوفاة، ١١ مرحلة",
    title_en: "The Medinan period",
    subtitle_en: "From the pledge of al-Aqabah to the death, eleven stages",
  },
];

export const SEERAH_STAGES: SeerahStage[] = [
  {
    slug: "before-the-call",
    order: 1,
    era: "mecca",
    title: "العالم قبل البعثة",
    title_en: "The world before the call",
    period_en: "Before the Year of the Elephant",
    summary_en:
      "Arabia was tribes, trade routes and unbroken wars, and Mecca held the House and the sanctuary, its people its guardians. Ibn Hisham opens with the worship of idols among the Arabs, those who remained on the way of Abraham, and those who followed the religion of the People of the Book. That setting is the background that explains why a message gathering people on the oneness of God was needed.",
    period: "قبل عام الفيل",
    summary:
      "جزيرة العرب كانت قبائل وطرق تجارة وحروب متصلة، ومكة فيها البيت والحرم وأهلها سدنة له. ابن هشام يفتتح بذكر عبادة الأصنام عند العرب، ومن بقي منهم على ملة إبراهيم، ومن كان على دين أهل الكتاب. والوضع ده هو الخلفية اللي بيشرح ليه كان في حاجة لرسالة تجمع الناس على توحيد.",
    ayahs: [{ surah: 3, from: 95, to: 97, note: "الحرم والبيت اللي قامت عليه مكة" }],
    locator: "المجلد الأول · أصل العرب",
  },
  {
    slug: "birth-and-upbringing",
    order: 2,
    era: "mecca",
    title: "المولد والنشأة",
    title_en: "Birth and upbringing",
    period_en: "The Year of the Elephant, then childhood",
    summary_en:
      "The Prophet, peace be upon him, was born in Mecca in the Year of the Elephant, fatherless, and his grandfather Abd al-Muttalib and then his uncle Abu Talib took charge of him. He grew up among the Banu Hashim, worked as a boy at herding sheep, and was known among his people as the truthful and the trustworthy before prophethood.",
    period: "عام الفيل، ثم الطفولة",
    summary:
      "اتولد النبي ﷺ في مكة في عام الفيل، يتيم الأب، واتكفل به جده عبد المطلب ثم عمه أبو طالب. نشأ في بني هاشم، واشتغل في الصغر برعي الغنم، واتعرف في قومه بالصادق الأمين قبل النبوة.",
    locator: "المجلد الأول · ولادة رسول الله ﷺ ورضاعته",
  },
  {
    slug: "youth-and-trade",
    order: 3,
    era: "mecca",
    title: "الشباب والتجارة",
    title_en: "Youth and trade",
    period_en: "Before the call",
    summary_en:
      "The Prophet, peace be upon him, went out with Khadijah's wealth to Syria, then married her, and he was twenty-five. When Quraysh rebuilt the Kaaba and disputed who should place the black stone, he judged between them and placed it with his own hand, a sign of his standing in Mecca before prophethood.",
    period: "قبل البعثة",
    summary:
      "خرج النبي ﷺ بمال خديجة رضي الله عنها إلى الشام، ثم اتزوجها، وكان عمره خمس وعشرين سنة. ولما أعادت قريش بناء الكعبة واختلفت فيمن يضع الحجر الأسود، حكم بينهم فوضعه بيده الشريفة، وده مثال على مكانته في مكة قبل النبوة.",
    locator: "المجلد الأول · حديث تزويج رسول الله ﷺ خديجة رضي الله عنها",
  },
  {
    slug: "revelation",
    order: 4,
    era: "mecca",
    title: "نزول الوحي",
    title_en: "The coming of revelation",
    period_en: "Thirteen years before the migration",
    summary_en:
      "In the cave of Hira Gabriel, peace be upon him, came down with the first verses of Surat al-Alaq, and the Prophet, peace be upon him, was forty. Khadijah, may God be pleased with her, took him to Waraqah ibn Nawfal, then revelation paused for a time, and after it came the opening of Surat al-Muddaththir with the command to rise and warn.",
    period: "قبل الهجرة بثلاث عشرة سنة",
    summary:
      "في غار حراء نزل جبريل عليه السلام بأول آيات سورة العلق، والنبي ﷺ عنده أربعون سنة. رجعت به خديجة رضي الله عنها إلى ورقة بن نوفل، ثم فتر الوحي فترة، وبعدها نزلت أوائل سورة المدثر بالأمر بالقيام والإنذار.",
    ayahs: [{ surah: 96, from: 1, to: 5, note: "أول ما نزل من القرآن" }],
    locator: "المجلد الأول · مبعث النبي ﷺ",
  },
  {
    slug: "secret-call",
    order: 5,
    era: "mecca",
    title: "الدعوة السرية",
    title_en: "The secret call",
    period_en: "The first years of the mission",
    summary_en:
      "The Prophet, peace be upon him, called his nearest kin secretly at the start of the mission, and the length of the secret stage is not fixed by a number in Ibn Hisham's life, though later writers gave three years. Khadijah, Abu Bakr, Ali, Zayd and others believed, and the house of al-Arqam was a school for those newly come. The stage was teaching oneness, prayer and refinement of character before any confrontation with Quraysh.",
    period: "أول البعثة",
    summary:
      "دعا النبي ﷺ الأقربين سرًّا في أول البعثة، والمدة اللي استمرت بيها المرحلة السرية مش محددة برقم في سيرة ابن هشام، وإن كان المتأخرون ذكروا ثلاث سنين. آمن به خديجة وأبو بكر وعلي وزيد وغيرهم، وكان بيت الأرقم مدرسة للداخلين الجدد. كانت المرحلة تعليم توحيد وصلاة وتزكية قبل أي مواجهة مع قريش.",
  },
  {
    slug: "public-call",
    order: 6,
    era: "mecca",
    title: "الجهر بالدعوة",
    title_en: "The public call",
    period_en: "After the secret stage",
    summary_en:
      "After \"And warn thy tribe of near kindred\" came down, the Prophet, peace be upon him, climbed al-Safa and called Quraysh, and they answered with denial and mockery. Open clash began, and Quraysh began to think of every means of turning people from Muhammad, peace be upon him.",
    period: "بعد المرحلة السرية",
    summary:
      "بعد نزول ﴿وَأَنذِرْ عَشِيرَتَكَ الْأَقْرَبِينَ﴾ صعد النبي ﷺ الصفا ودعا قريشًا، فردّوا عليه بالتكذيب والسخرية. بدأ الصدام العلني، وبدأت قريش تفكر في صد الناس عن محمد ﷺ بكل وسيلة.",
    ayahs: [{ surah: 26, from: 214, to: 216, note: "الأمر بإنذار العشيرة الأقربين" }],
    locator: "المجلد الأول · مباداة رسول الله ﷺ قومه وما كان منهم",
  },
  {
    slug: "persecution",
    order: 7,
    era: "mecca",
    title: "الأذى والاضطهاد",
    title_en: "Harm and persecution",
    period_en: "After the public call",
    summary_en:
      "The clash turned from argument to torture of the weak among the Muslims: Bilal, Ammar, Sumayyah, the family of Yasir and others. The Prophet, peace be upon him, was himself under the protection of Abu Talib, so the pressure fell on the weak, and that is what set them thinking of migration.",
    period: "بعد الجهر",
    summary:
      "اتحول الصدام من جدال إلى تعذيب للمستضعفين من المسلمين: بلال وعمار وسمية وآل ياسر وغيرهم. النبي ﷺ نفسه كان في حماية أبي طالب، فالضغط وقع على الضعفاء، وده اللي دفع للتفكير في هجرة.",
    locator: "المجلد الأول · ذكر ما لقى رسول الله ﷺ من قومه",
  },
  {
    slug: "abyssinia",
    order: 8,
    era: "mecca",
    title: "الهجرة إلى الحبشة",
    title_en: "The migration to Abyssinia",
    period_en: "Between the fourth and sixth years of the mission, and the reporters differ on the year",
    summary_en:
      "The first group of the Muslims went out to Abyssinia to al-Najashi, a king with whom no one was wronged. Jafar ibn Abi Talib, may God be pleased with him, recited to al-Najashi from Surat Maryam, and he refused to hand them over to the representatives of Quraysh.",
    period: "بين الرابعة والسادسة من البعثة، والرواة يختلفون في السنة",
    summary:
      "خرجت أول طائفة من المسلمين إلى الحبشة عند النجاشي، وكان ملكًا لا يُظلم عنده أحد. قرأ جعفر بن أبي طالب رضي الله عنه على النجاشي من سورة مريم، فرفض تسليمهم لممثلي قريش.",
    ayahs: [{ surah: 19, from: 16, to: 33, note: "ما قرأه جعفر على النجاشي" }],
  },
  {
    slug: "boycott",
    order: 9,
    era: "mecca",
    title: "حصار الشعب",
    title_en: "The boycott in the valley",
    period_en: "From the seventh year of the mission, and the length of the boycott is disputed",
    summary_en:
      "Quraysh boycotted the Banu Hashim and the Banu al-Muttalib and confined them in the valley of Abu Talib, and the well-known length of the boycott is three years, with some reports saying less or more. When God voided the document and they came out, the year of grief came with the death of Khadijah, may God be pleased with her, and Abu Talib died after her, and the reports differ on the span between the two deaths.",
    period: "من السنة السابعة من البعثة، ومدة الحصار فيها خلاف",
    summary:
      "قاطعت قريش بني هاشم وبني المطلب وحاصرتهم في شعب أبي طالب، والمشهور في مدة الحصار ثلاث سنين، وفي بعض الروايات أقل أو أكثر. لما نقض الله الصحيفة وخرجوا، جاء عام الحزن بوفاة خديجة رضي الله عنها، وتُوفي أبو طالب بعدها، والروايات تختلف في مقدار ما بين الوفاتين.",
  },
  {
    slug: "taif",
    order: 10,
    era: "mecca",
    title: "الطائف",
    title_en: "Al-Taif",
    period_en: "The tenth year of the mission as commonly held, and it is also said later",
    summary_en:
      "The Prophet, peace be upon him, went out to al-Taif calling Thaqif, and they refused him and set their fools on him. On his return he prayed that God would guide his people, and that was the beginning of the search for a land that would support the call, and he began offering himself to the tribes at the seasons.",
    period: "السنة العاشرة من البعثة على المشهور، ويُقال بعدها",
    summary:
      "خرج النبي ﷺ إلى الطائف يدعو ثقيفًا، فردّوه وأغروا به سفهاءهم. في رجوعه دعا الله أن يهدي قومه، وده كان بداية البحث عن أرض تنصر الدعوة، وبدأ يعرض نفسه على القبائل في المواسم.",
    locator: "المجلد الأول · سعي الرسول إلى ثقيف يطلب النصرة",
  },
  {
    slug: "isra-and-miraj",
    order: 11,
    era: "mecca",
    title: "الإسراء والمعراج",
    title_en: "The night journey and the ascent",
    period_en: "Before the migration, and its length is disputed between a year and a year and a half",
    summary_en:
      "The Prophet, peace be upon him, was carried by night from the Sacred Mosque to the Farthest Mosque, then taken up through the heaven, and the five prayers were made obligatory. Abu Bakr affirmed him and was named al-Siddiq, Quraysh denied the report, and the journey prepared a new stage.",
    period: "قبل الهجرة، والمدة فيها خلاف بين سنة وسنة ونصف",
    summary:
      "أُسري بالنبي ﷺ من المسجد الحرام إلى المسجد الأقصى، ثم عُرج به إلى السماء، وفُرضت الصلوات الخمس. صدّقه أبو بكر فسُمي الصديق، وكذّبت قريش الخبر، وكانت الرحلة تمهيدًا لمرحلة جديدة.",
    ayahs: [{ surah: 17, from: 1, to: 1, note: "الإسراء في أول سورة الإسراء" }],
    locator: "المجلد الأول · ذكر الإسراء والمعراج",
  },
  {
    slug: "aqabah-pledges",
    order: 12,
    era: "medina",
    title: "بيعتا العقبة",
    title_en: "The two pledges of al-Aqabah",
    period_en: "About two to three years before the migration",
    summary_en:
      "The meeting with the Ansar began at the seasons: six believed the first time, then twelve pledged the first pledge of al-Aqabah, and he sent Musab ibn Umayr with them to teach the Quran. Then came the second pledge of al-Aqabah with seventy-three men and two women, and in it came permission to migrate.",
    period: "قبل الهجرة بنحو سنتين إلى ثلاث",
    summary:
      "بدأ اللقاء مع الأنصار في المواسم: ستة آمنوا أول مرة، ثم اثنا عشر بايعوا بيعة العقبة الأولى، وبعث معهم مصعب بن عمير يعلّم القرآن. ثم جاءت بيعة العقبة الثانية بثلاثة وسبعين رجلًا وامرأتين، وفيها الإذن بالهجرة.",
    locator: "المجلد الأول · بدء إسلام الأنصار",
  },
  {
    slug: "hijra",
    order: 13,
    era: "medina",
    title: "الهجرة",
    title_en: "The migration",
    period_en: "The first year of the migration",
    summary_en:
      "God gave the Prophet, peace be upon him, permission to migrate, and he went out with Abu Bakr and the two hid in the cave of Thawr, and God saved His prophet from the plot of Quraysh. He reached Quba and then Medina and built the mosque, and from the migration the Islamic calendar began in the caliphate of Umar, may God be pleased with him.",
    period: "السنة الأولى للهجرة",
    summary:
      "أذن الله للنبي ﷺ بالهجرة، فخرج مع أبي بكر واختفيا في غار ثور، ونجّى الله نبيه من مؤامرة قريش. وصل إلى قباء ثم المدينة، فبنى المسجد، ومنها بدأ التاريخ الإسلامي في خلافة عمر رضي الله عنه.",
    ayahs: [{ surah: 9, from: 40, to: 40, note: "﴿ثاني اثنين إذ هما في الغار﴾" }],
    locator: "المجلد الأول · هجرة الرسول ﷺ",
  },
  {
    slug: "building-the-state",
    order: 14,
    era: "medina",
    title: "بناء الدولة",
    title_en: "Building the state",
    period_en: "The first and second years",
    summary_en:
      "The Prophet, peace be upon him, wrote the document of Medina between the emigrants, the helpers and the Jews, and made brothers between the emigrants and the helpers. The call to prayer, the congregation and the change of direction towards the Kaaba were set in order and the first expeditions were sent, and the society turned from tribes into one community.",
    period: "السنة الأولى والثانية",
    summary:
      "كتب النبي ﷺ صحيفة المدينة بين المهاجرين والأنصار واليهود، وآخى بين المهاجرين والأنصار. اتنظم الأذان والجماعة وتغيير القبلة إلى الكعبة، وبُعثت أول السرايا، فاتحوّل المجتمع من قبائل إلى جماعة واحدة.",
  },
  {
    slug: "badr",
    order: 15,
    era: "medina",
    title: "غزوة بدر",
    title_en: "The battle of Badr",
    period_en: "Ramadan, the second year",
    summary_en:
      "The Muslims went out to intercept a caravan of Quraysh, and it was the greater Badr, and a few overcame many by God's leave. It was the first great meeting between truth and falsehood, prisoners were taken from Quraysh, and God named it the day of distinction.",
    period: "رمضان، السنة الثانية",
    summary:
      "خرج المسلمون لاعتراض عير لقريش، فكانت بدر الكبرى، وقلّة تغلبت على كثرة بإذن الله. كانت أول مواجهة كبرى بين الحق والباطل، وفيها أُسر من قريش، وسمّاها الله يوم الفرقان.",
    ayahs: [
      { surah: 8, from: 5, to: 19, note: "سياق الأنفال في بدر" },
      { surah: 3, from: 123, to: 127, note: "﴿ولقد نصركم الله ببدر﴾" },
    ],
    battles: [{ slug: "badr", name: "غزوة بدر الكبرى" }],
    locator: "المجلد الأول · غزوة بدر الكبرى",
  },
  {
    slug: "uhud",
    order: 16,
    era: "medina",
    title: "غزوة أحد",
    title_en: "The battle of Uhud",
    period_en: "Shawwal, the third year",
    summary_en:
      "Quraysh went out for revenge, and the archers held the position they were ordered to hold and then disobeyed, so victory turned into a test, and Hamzah, may God be pleased with him, and seventy of the Muslims were killed. The verses of Al Imran came down explaining the lesson and setting out the causes of what had happened.",
    period: "شوال، السنة الثالثة",
    summary:
      "خرجت قريش للثأر، ووقف الرماة كما أُمرهم ثم خالفوا الأمر، فانقلب النصر إلى اختبار، واستُشهد حمزة رضي الله عنه وسبعون من المسلمين. نزلت آيات آل عمران تشرح الدرس وتفصّل أسباب ما جرى.",
    ayahs: [{ surah: 3, from: 152, to: 155, note: "آيات أحد في آل عمران" }],
    battles: [{ slug: "uhud", name: "غزوة أحد" }],
  },
  {
    slug: "khandaq",
    order: 17,
    era: "medina",
    title: "غزوة الخندق",
    title_en: "The battle of the trench",
    period_en: "The fifth year as commonly held, and the fourth is also said",
    summary_en:
      "The confederates of Quraysh and those with them allied to besiege Medina, and the trench was dug on the advice of Salman al-Farisi. The siege was long and hard on the Muslims, then God scattered the confederates with a wind, the alliance broke up, and Medina came out safe.",
    period: "السنة الخامسة على المشهور، ويُقال الرابعة",
    summary:
      "تحالف الأحزاب من قريش ومن لفّها لحصار المدينة، فحُفر الخندق بمشورة سلمان الفارسي. طال الحصار واشتد الحصار على المسلمين، ثم فرّق الله الأحزاب بريح، وانفضّ الحلف، وعادت المدينة سالمة.",
    ayahs: [{ surah: 33, from: 9, to: 27, note: "آيات الأحزاب" }],
    battles: [{ slug: "khandaq", name: "غزوة الخندق" }],
  },
  {
    slug: "hudaybiyah",
    order: 18,
    era: "medina",
    title: "صلح الحديبية",
    title_en: "The truce of al-Hudaybiyah",
    period_en: "Dhu al-Qadah, the sixth year",
    summary_en:
      "The Muslims went out for the lesser pilgrimage and Quraysh barred them at al-Hudaybiyah, and they pledged the Prophet, peace be upon him, the pledge of good pleasure under the tree. The truce was made on terms harsh on their face, Surat al-Fath came down, and it was a clear victory through which the call opened.",
    period: "ذو القعدة، السنة السادسة",
    summary:
      "خرج المسلمون للعمرة، فصدّتهم قريش عند الحديبية، وبايعوا النبي ﷺ بيعة الرضوان تحت الشجرة. تمّ الصلح بشروط قاسية في ظاهرها، ونزلت سورة الفتح، وكان فتحًا مبينًا انفتحت به الدعوة.",
    ayahs: [{ surah: 48, from: 1, to: 3, note: "﴿إنا فتحنا لك فتحًا مبينًا﴾" }],
  },
  {
    slug: "khaybar-and-mutah",
    order: 19,
    era: "medina",
    title: "خيبر ومؤتة",
    title_en: "Khaybar and Mutah",
    period_en: "The seventh and eighth years",
    summary_en:
      "God opened Khaybar to the Muslims after al-Hudaybiyah, and the hope of the confederates in gathering them was cut off. At Mutah the army went out to meet the Romans and the three commanders were killed until Khalid ibn al-Walid took over and brought the army away, and it was a prelude to greater conquests.",
    period: "السنة السابعة والثامنة",
    summary:
      "فتح الله خيبر على المسلمين بعد الحديبية، فانقطع أمل الأحزاب في تجميعهم. وفي مؤتة، خرج الجيش لملاقاة الروم، واستُشهد القادة الثلاثة حتى تولّى خالد بن الوليد فأنقذ الجيش، وكانت مقدمة لفتوح أعظم.",
    battles: [{ slug: "khaybar", name: "غزوة خيبر" }, { slug: "mu-tah", name: "غزوة مؤتة" }],
  },
  {
    slug: "mecca-conquest",
    order: 20,
    era: "medina",
    title: "فتح مكة",
    title_en: "The conquest of Mecca",
    period_en: "Ramadan, the eighth year",
    summary_en:
      "Quraysh broke the condition of the truce, and the Prophet, peace be upon him, entered Mecca with an army that could not be resisted, entering it humbly on his mount, thankful to God. He made blood and wealth inviolable and pardoned its people with a general pardon, and the battle of Hunayn came after it to settle the conquest.",
    period: "رمضان، السنة الثامنة",
    summary:
      "نقضت قريش شرط الصلح، فدخل النبي ﷺ مكة بجيش لا يقاوم، ودخلها متواضعًا على راحلته شاكرًا لله. حرم الدم والمال وعفا عن أهلها عفوًا عامًا، ثم غزوة حنين بعدها لتثبيت الفتح.",
    ayahs: [{ surah: 110, from: 1, to: 3, note: "سورة النصر عند جمهور المفسرين في فتح مكة" }],
    battles: [{ slug: "hunayn", name: "غزوة حنين" }],
  },
  {
    slug: "tabuk-and-delegations",
    order: 21,
    era: "medina",
    title: "تبوك والوفود",
    title_en: "Tabuk and the delegations",
    period_en: "The ninth year",
    summary_en:
      "The Muslims went out to Tabuk in severe heat and at cost to their means, and there was no fighting, and the victory was in awe and in security. Then the tribes of the Arabs came in succession to Medina, so the year was called the year of the delegations, and Abu Bakr, may God be pleased with him, led the people in the pilgrimage.",
    period: "السنة التاسعة",
    summary:
      "خرج المسلمون إلى تبوك في شدة الحر وجهد النفقة، فلم يكن قتال، وكان الفتح بالهيبة والأمن. ثم توافدت قبائل العرب على المدينة، فسُمي العام عام الوفود، وخرج أبو بكر رضي الله عنه بالناس في الحج.",
    ayahs: [{ surah: 9, from: 117, to: 118, note: "آيات غزوة العسرة" }],
    battles: [{ slug: "tabuk", name: "غزوة تبوك" }],
  },
  {
    slug: "farewell-and-death",
    order: 22,
    era: "medina",
    title: "حجة الوداع والوفاة",
    title_en: "The farewell pilgrimage and the death",
    period_en: "The tenth and eleventh years",
    summary_en:
      "The Prophet, peace be upon him, performed the farewell pilgrimage with the Muslims who were with him, and at Arafah he preached a sermon gathering the roots of the religion and of rights. \"This day I have perfected for you your religion\" came down in that season, then he fell ill and passed to his Lord in Rabi al-Awwal of the eleventh year of the migration.",
    period: "السنة العاشرة والحادية عشرة",
    summary:
      "حجّ النبي ﷺ حجّة الوداع بمن معه من المسلمين، وخطب فيهم بعرفة خطبة جامعة لأصول الدين والحقوق. نزل ﴿اليوم أكملت لكم دينكم﴾ في هذا الموسم، ثم مرض بعدها وانتقل إلى ربه في ربيع الأول سنة إحدى عشرة للهجرة.",
    ayahs: [{ surah: 5, from: 3, to: 3, note: "﴿اليوم أكملت لكم دينكم﴾" }],
  },
];
