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
  /** The title in English. Required, so a new stage cannot be added without one. */
  titleEn: string;
  /** A short period label, in the coarsest terms that are not disputed. */
  period: string;
  periodEn: string;
  /** Two or three sentences of editorial summary. */
  summary: string;
  summaryEn: string;
  /** Ayat that meet this stage, where the link is well established. */
  ayahs?: {
    surah: number;
    from: number;
    to: number;
    note: string;
    noteEn: string;
  }[];
  /** Where the stage sits in the printed book, by chapter title from the source index. */
  locator?: string;
  locatorEn?: string;
  /** Battles already on the site that belong to this stage, by their live slug. */
  battles?: { slug: string; name: string; nameEn: string }[];
};

export const SEERAH_SOURCE = {
  work: "السيرة النبوية لابن هشام",
  author: "عبد الملك بن هشام (ت ٢١٨هـ)",
  license: "ملك عام، والنسخة المكتوبة من ويكي مصدر برخصة CC BY-SA 4.0",
  note: "الملخّص تحريري من غير نقل حرفي، ونقل النص الكامل لابن هشام مرحلة مرحلة لسه شغل جاي.",
  workEn: "The Prophetic Biography of Ibn Hisham",
  authorEn: "Abd al-Malik ibn Hisham (d. 218 AH)",
  licenseEn:
    "Public domain; the written copy is from Wikisource under CC BY-SA 4.0",
  noteEn:
    "The summary above is editorial and not a quotation, and carrying Ibn Hisham's full text stage by stage is still work to come.",
} as const;

export type SeerahEraRow = {
  id: SeerahEra;
  title: string;
  titleEn: string;
  subtitle: string;
  subtitleEn: string;
};

export const SEERAH_ERAS: SeerahEraRow[] = [
  {
    id: "mecca",
    title: "المرحلة المكية",
    titleEn: "The Meccan period",
    subtitle: "من الميلاد إلى الإسراء، ١١ مرحلة",
    subtitleEn: "From birth to the night journey, 11 stages",
  },
  {
    id: "medina",
    title: "المرحلة المدنية",
    titleEn: "The Medinan period",
    subtitle: "من بيعة العقبة إلى الوفاة، ١١ مرحلة",
    subtitleEn: "From the pledge of al-Aqabah to his death, 11 stages",
  },
];

export const SEERAH_STAGES: SeerahStage[] = [
  {
    slug: "before-the-call",
    titleEn: "The world before the call",
    periodEn: "Before the Year of the Elephant",
    summaryEn:
      "Arabia was tribes, trade routes and near-continuous war, and Mecca held the House and the sanctuary with its people as its custodians. Ibn Hisham opens with the idol worship of the Arabs, those who stayed on the way of Ibrahim, and those who followed the people of the Book. That setting is the background that explains why a message gathering people on tawhid was needed.",
    locatorEn: "Volume 1 · The origin of the Arabs",
    order: 1,
    era: "mecca",
    title: "العالم قبل البعثة",
    period: "قبل عام الفيل",
    summary:
      "جزيرة العرب كانت قبائل وطرق تجارة وحروب متصلة، ومكة فيها البيت والحرم وأهلها سدنة له. ابن هشام يفتتح بذكر عبادة الأصنام عند العرب، ومن بقي منهم على ملة إبراهيم، ومن كان على دين أهل الكتاب. والوضع ده هو الخلفية اللي بيشرح ليه كان في حاجة لرسالة تجمع الناس على توحيد.",
    ayahs: [
      {
        surah: 3,
        from: 95,
        to: 97,
        note: "الحرم والبيت اللي قامت عليه مكة",
        noteEn: "The sanctuary and the House that Mecca grew around",
      },
    ],
    locator: "المجلد الأول · أصل العرب",
  },
  {
    slug: "birth-and-upbringing",
    titleEn: "Birth and upbringing",
    periodEn: "The Year of the Elephant, then childhood",
    summaryEn:
      "The Prophet ﷺ was born in Mecca in the Year of the Elephant, his father already dead, and his grandfather Abd al-Muttalib and then his uncle Abu Talib took charge of him. He grew up among Banu Hashim, herded sheep as a boy, and was known among his people as the truthful and the trustworthy before prophethood.",
    locatorEn:
      "Volume 1 · The birth of the Messenger of Allah ﷺ and his nursing",
    order: 2,
    era: "mecca",
    title: "المولد والنشأة",
    period: "عام الفيل، ثم الطفولة",
    summary:
      "اتولد النبي ﷺ في مكة في عام الفيل، يتيم الأب، واتكفل به جده عبد المطلب ثم عمه أبو طالب. نشأ في بني هاشم، واشتغل في الصغر برعي الغنم، واتعرف في قومه بالصادق الأمين قبل النبوة.",
    locator: "المجلد الأول · ولادة رسول الله ﷺ ورضاعته",
  },
  {
    slug: "youth-and-trade",
    titleEn: "Youth and trade",
    periodEn: "Before the call",
    summaryEn:
      "The Prophet ﷺ travelled to Syria with Khadijah's wealth and then married her, at the age of twenty-five. When Quraysh rebuilt the Kaaba and quarrelled over who would place the Black Stone, he judged between them and placed it with his own hand, which shows the standing he held in Mecca before prophethood.",
    locatorEn:
      "Volume 1 · The marriage of the Messenger of Allah ﷺ to Khadijah",
    order: 3,
    era: "mecca",
    title: "الشباب والتجارة",
    period: "قبل البعثة",
    summary:
      "خرج النبي ﷺ بمال خديجة رضي الله عنها إلى الشام، ثم اتزوجها، وكان عمره خمس وعشرين سنة. ولما أعادت قريش بناء الكعبة واختلفت فيمن يضع الحجر الأسود، حكم بينهم فوضعه بيده الشريفة، وده مثال على مكانته في مكة قبل النبوة.",
    locator: "المجلد الأول · حديث تزويج رسول الله ﷺ خديجة رضي الله عنها",
  },
  {
    slug: "revelation",
    titleEn: "The first revelation",
    periodEn: "Thirteen years before the migration",
    summaryEn:
      "In the cave of Hira, Jibril brought the first verses of Surah al-Alaq when the Prophet ﷺ was forty. Khadijah took him to Waraqah ibn Nawfal, then the revelation paused for a time, and after that the opening of Surah al-Muddaththir came down with the command to rise and warn.",
    locatorEn: "Volume 1 · The sending of the Prophet ﷺ",
    order: 4,
    era: "mecca",
    title: "نزول الوحي",
    period: "قبل الهجرة بثلاث عشرة سنة",
    summary:
      "في غار حراء نزل جبريل عليه السلام بأول آيات سورة العلق، والنبي ﷺ عنده أربعون سنة. رجعت به خديجة رضي الله عنها إلى ورقة بن نوفل، ثم فتر الوحي فترة، وبعدها نزلت أوائل سورة المدثر بالأمر بالقيام والإنذار.",
    ayahs: [
      {
        surah: 96,
        from: 1,
        to: 5,
        note: "أول ما نزل من القرآن",
        noteEn: "The first of the Quran to be revealed",
      },
    ],
    locator: "المجلد الأول · مبعث النبي ﷺ",
  },
  {
    slug: "secret-call",
    titleEn: "The quiet call",
    periodEn: "The first years of the mission",
    summaryEn:
      "At the start of the mission the Prophet ﷺ called those closest to him quietly, and Ibn Hisham gives no fixed number for how long that phase lasted, though later writers say three years. Khadijah, Abu Bakr, Ali, Zayd and others believed, and the house of al-Arqam was a school for new arrivals. It was a stage of teaching tawhid, prayer and purification before any confrontation with Quraysh.",
    order: 5,
    era: "mecca",
    title: "الدعوة السرية",
    period: "أول البعثة",
    summary:
      "دعا النبي ﷺ الأقربين سرًّا في أول البعثة، والمدة اللي استمرت بيها المرحلة السرية مش محددة برقم في سيرة ابن هشام، وإن كان المتأخرون ذكروا ثلاث سنين. آمن به خديجة وأبو بكر وعلي وزيد وغيرهم، وكان بيت الأرقم مدرسة للداخلين الجدد. كانت المرحلة تعليم توحيد وصلاة وتزكية قبل أي مواجهة مع قريش.",
  },
  {
    slug: "public-call",
    titleEn: "The public call",
    periodEn: "After the quiet phase",
    summaryEn:
      "After ﴿And warn your nearest kin﴾ came down, the Prophet ﷺ climbed al-Safa and called Quraysh, and they answered with denial and mockery. Open confrontation began, and Quraysh started looking for every means to turn people away from Muhammad ﷺ.",
    locatorEn:
      "Volume 1 · The Messenger of Allah ﷺ calling his people, and what they did",
    order: 6,
    era: "mecca",
    title: "الجهر بالدعوة",
    period: "بعد المرحلة السرية",
    summary:
      "بعد نزول ﴿وَأَنذِرْ عَشِيرَتَكَ الْأَقْرَبِينَ﴾ صعد النبي ﷺ الصفا ودعا قريشًا، فردّوا عليه بالتكذيب والسخرية. بدأ الصدام العلني، وبدأت قريش تفكر في صد الناس عن محمد ﷺ بكل وسيلة.",
    ayahs: [
      {
        surah: 26,
        from: 214,
        to: 216,
        note: "الأمر بإنذار العشيرة الأقربين",
        noteEn: "The command to warn the nearest kin",
      },
    ],
    locator: "المجلد الأول · مباداة رسول الله ﷺ قومه وما كان منهم",
  },
  {
    slug: "persecution",
    titleEn: "Harm and persecution",
    periodEn: "After the public call",
    summaryEn:
      "The confrontation turned from argument into torture of the weakest Muslims: Bilal, Ammar, Sumayyah, the family of Yasir and others. The Prophet ﷺ himself was under Abu Talib's protection, so the pressure fell on the weak, and that is what set off the thought of migrating.",
    locatorEn: "Volume 1 · What the Messenger of Allah ﷺ met from his people",
    order: 7,
    era: "mecca",
    title: "الأذى والاضطهاد",
    period: "بعد الجهر",
    summary:
      "اتحول الصدام من جدال إلى تعذيب للمستضعفين من المسلمين: بلال وعمار وسمية وآل ياسر وغيرهم. النبي ﷺ نفسه كان في حماية أبي طالب، فالضغط وقع على الضعفاء، وده اللي دفع للتفكير في هجرة.",
    locator: "المجلد الأول · ذكر ما لقى رسول الله ﷺ من قومه",
  },
  {
    slug: "abyssinia",
    titleEn: "The migration to Abyssinia",
    periodEn:
      "Between the fourth and sixth year of the mission, and the narrators differ on the year",
    summaryEn:
      "The first group of Muslims left for Abyssinia to the Negus, a king under whom no one was wronged. Ja'far ibn Abi Talib recited to him from Surah Maryam, and he refused to hand them over to the envoys of Quraysh.",
    order: 8,
    era: "mecca",
    title: "الهجرة إلى الحبشة",
    period: "بين الرابعة والسادسة من البعثة، والرواة يختلفون في السنة",
    summary:
      "خرجت أول طائفة من المسلمين إلى الحبشة عند النجاشي، وكان ملكًا لا يُظلم عنده أحد. قرأ جعفر بن أبي طالب رضي الله عنه على النجاشي من سورة مريم، فرفض تسليمهم لممثلي قريش.",
    ayahs: [
      {
        surah: 19,
        from: 16,
        to: 33,
        note: "ما قرأه جعفر على النجاشي",
        noteEn: "What Ja'far recited to the Negus",
      },
    ],
  },
  {
    slug: "boycott",
    titleEn: "The boycott in the valley",
    periodEn:
      "From the seventh year of the mission, and the length of the boycott is disputed",
    summaryEn:
      "Quraysh boycotted Banu Hashim and Banu al-Muttalib and besieged them in the valley of Abu Talib, and the well-known length is three years, with some reports saying more and some less. When Allah caused the document to be eaten and they came out, the Year of Sorrow came with the death of Khadijah, and Abu Talib died after her, and the reports differ on how long was between the two deaths.",
    order: 9,
    era: "mecca",
    title: "حصار الشعب",
    period: "من السنة السابعة من البعثة، ومدة الحصار فيها خلاف",
    summary:
      "قاطعت قريش بني هاشم وبني المطلب وحاصرتهم في شعب أبي طالب، والمشهور في مدة الحصار ثلاث سنين، وفي بعض الروايات أقل أو أكثر. لما نقض الله الصحيفة وخرجوا، جاء عام الحزن بوفاة خديجة رضي الله عنها، وتُوفي أبو طالب بعدها، والروايات تختلف في مقدار ما بين الوفاتين.",
  },
  {
    slug: "taif",
    titleEn: "Ta'if",
    periodEn:
      "The tenth year of the mission in the well-known view, and some say later",
    summaryEn:
      "The Prophet ﷺ went out to Ta'if to call Thaqif, and they refused him and set their foolish against him. On the way back he asked Allah to guide his people, and that was the beginning of the search for a land that would help the call, and he began offering himself to the tribes at the seasons.",
    locatorEn: "Volume 1 · The Messenger seeking support from Thaqif",
    order: 10,
    era: "mecca",
    title: "الطائف",
    period: "السنة العاشرة من البعثة على المشهور، ويُقال بعدها",
    summary:
      "خرج النبي ﷺ إلى الطائف يدعو ثقيفًا، فردّوه وأغروا به سفهاءهم. في رجوعه دعا الله أن يهدي قومه، وده كان بداية البحث عن أرض تنصر الدعوة، وبدأ يعرض نفسه على القبائل في المواسم.",
    locator: "المجلد الأول · سعي الرسول إلى ثقيف يطلب النصرة",
  },
  {
    slug: "isra-and-miraj",
    titleEn: "The night journey and the ascent",
    periodEn:
      "Before the migration, and the gap is disputed between one year and a year and a half",
    summaryEn:
      "The Prophet ﷺ was taken by night from the Sacred Mosque to the Farthest Mosque and then up through the heavens, and the five prayers were made obligatory. Abu Bakr believed him and was named al-Siddiq, Quraysh denied the report, and the journey prepared the way for a new phase.",
    locatorEn: "Volume 1 · The night journey and the ascent",
    order: 11,
    era: "mecca",
    title: "الإسراء والمعراج",
    period: "قبل الهجرة، والمدة فيها خلاف بين سنة وسنة ونصف",
    summary:
      "أُسري بالنبي ﷺ من المسجد الحرام إلى المسجد الأقصى، ثم عُرج به إلى السماء، وفُرضت الصلوات الخمس. صدّقه أبو بكر فسُمي الصديق، وكذّبت قريش الخبر، وكانت الرحلة تمهيدًا لمرحلة جديدة.",
    ayahs: [
      {
        surah: 17,
        from: 1,
        to: 1,
        note: "الإسراء في أول سورة الإسراء",
        noteEn: "The night journey, at the opening of Surah al-Isra",
      },
    ],
    locator: "المجلد الأول · ذكر الإسراء والمعراج",
  },
  {
    slug: "aqabah-pledges",
    titleEn: "The two pledges of al-Aqabah",
    periodEn: "About two to three years before the migration",
    summaryEn:
      "The meeting with the Ansar began at the seasons: six believed the first time, then twelve gave the first pledge of al-Aqabah, and he sent Mus'ab ibn Umayr with them to teach the Quran. Then came the second pledge with seventy-three men and two women, and with it came the permission to migrate.",
    locatorEn: "Volume 1 · The beginning of the Ansar's Islam",
    order: 12,
    era: "medina",
    title: "بيعتا العقبة",
    period: "قبل الهجرة بنحو سنتين إلى ثلاث",
    summary:
      "بدأ اللقاء مع الأنصار في المواسم: ستة آمنوا أول مرة، ثم اثنا عشر بايعوا بيعة العقبة الأولى، وبعث معهم مصعب بن عمير يعلّم القرآن. ثم جاءت بيعة العقبة الثانية بثلاثة وسبعين رجلًا وامرأتين، وفيها الإذن بالهجرة.",
    locator: "المجلد الأول · بدء إسلام الأنصار",
  },
  {
    slug: "hijra",
    titleEn: "The migration",
    periodEn: "The first year of the migration",
    summaryEn:
      "Allah gave the Prophet ﷺ permission to migrate, so he left with Abu Bakr and the two hid in the cave of Thawr, and Allah saved His prophet from the plot of Quraysh. He reached Quba and then Madinah and built the mosque, and from there the Islamic calendar began under the caliphate of Umar.",
    locatorEn: "Volume 1 · The migration of the Messenger of Allah ﷺ",
    order: 13,
    era: "medina",
    title: "الهجرة",
    period: "السنة الأولى للهجرة",
    summary:
      "أذن الله للنبي ﷺ بالهجرة، فخرج مع أبي بكر واختفيا في غار ثور، ونجّى الله نبيه من مؤامرة قريش. وصل إلى قباء ثم المدينة، فبنى المسجد، ومنها بدأ التاريخ الإسلامي في خلافة عمر رضي الله عنه.",
    ayahs: [
      {
        surah: 9,
        from: 40,
        to: 40,
        note: "﴿ثاني اثنين إذ هما في الغار﴾",
        noteEn: "﴿the second of the two, when they were in the cave﴾",
      },
    ],
    locator: "المجلد الأول · هجرة الرسول ﷺ",
  },
  {
    slug: "building-the-state",
    titleEn: "Building the community",
    periodEn: "The first and second years",
    summaryEn:
      "The Prophet ﷺ wrote the document of Madinah between the Muhajirun, the Ansar and the Jews, and paired the Muhajirun with the Ansar. The call to prayer and the congregation were organised, the qiblah was turned to the Kaaba, and the first expeditions were sent, so the society moved from tribes to one community.",
    order: 14,
    era: "medina",
    title: "بناء الدولة",
    period: "السنة الأولى والثانية",
    summary:
      "كتب النبي ﷺ صحيفة المدينة بين المهاجرين والأنصار واليهود، وآخى بين المهاجرين والأنصار. اتنظم الأذان والجماعة وتغيير القبلة إلى الكعبة، وبُعثت أول السرايا، فاتحوّل المجتمع من قبائل إلى جماعة واحدة.",
  },
  {
    slug: "badr",
    titleEn: "The Battle of Badr",
    periodEn: "Ramadan, the second year",
    summaryEn:
      "The Muslims went out to intercept a caravan of Quraysh and it became the great Badr, where a few overcame many by the permission of Allah. It was the first great meeting between truth and falsehood, captives were taken from Quraysh, and Allah named it the Day of Distinction.",
    locatorEn: "Volume 1 · The great Battle of Badr",
    order: 15,
    era: "medina",
    title: "غزوة بدر",
    period: "رمضان، السنة الثانية",
    summary:
      "خرج المسلمون لاعتراض عير لقريش، فكانت بدر الكبرى، وقلّة تغلبت على كثرة بإذن الله. كانت أول مواجهة كبرى بين الحق والباطل، وفيها أُسر من قريش، وسمّاها الله يوم الفرقان.",
    ayahs: [
      {
        surah: 8,
        from: 5,
        to: 19,
        note: "سياق الأنفال في بدر",
        noteEn: "The context of al-Anfal at Badr",
      },
      {
        surah: 3,
        from: 123,
        to: 127,
        note: "﴿ولقد نصركم الله ببدر﴾",
        noteEn: "﴿Allah had already given you victory at Badr﴾",
      },
    ],
    battles: [
      {
        slug: "badr",
        name: "غزوة بدر الكبرى",
        nameEn: "The great Battle of Badr",
      },
    ],
    locator: "المجلد الأول · غزوة بدر الكبرى",
  },
  {
    slug: "uhud",
    titleEn: "The Battle of Uhud",
    periodEn: "Shawwal, the third year",
    summaryEn:
      "Quraysh came out for revenge, the archers held the position they were ordered to hold and then left it, and victory turned into a test; Hamzah and seventy Muslims were killed. Verses of Al Imran came down explaining the lesson and setting out the causes of what happened.",
    order: 16,
    era: "medina",
    title: "غزوة أحد",
    period: "شوال، السنة الثالثة",
    summary:
      "خرجت قريش للثأر، ووقف الرماة كما أُمرهم ثم خالفوا الأمر، فانقلب النصر إلى اختبار، واستُشهد حمزة رضي الله عنه وسبعون من المسلمين. نزلت آيات آل عمران تشرح الدرس وتفصّل أسباب ما جرى.",
    ayahs: [
      {
        surah: 3,
        from: 152,
        to: 155,
        note: "آيات أحد في آل عمران",
        noteEn: "The verses of Uhud in Al Imran",
      },
    ],
    battles: [{ slug: "uhud", name: "غزوة أحد", nameEn: "The Battle of Uhud" }],
  },
  {
    slug: "khandaq",
    titleEn: "The Battle of the Trench",
    periodEn: "The fifth year in the well-known view, and some say the fourth",
    summaryEn:
      "The confederates of Quraysh and their allies gathered to besiege Madinah, so a trench was dug on the advice of Salman al-Farisi. The siege lengthened and pressed hard on the Muslims, then Allah scattered the confederates with a wind, the alliance broke up, and Madinah was safe again.",
    order: 17,
    era: "medina",
    title: "غزوة الخندق",
    period: "السنة الخامسة على المشهور، ويُقال الرابعة",
    summary:
      "تحالف الأحزاب من قريش ومن لفّها لحصار المدينة، فحُفر الخندق بمشورة سلمان الفارسي. طال الحصار واشتد الحصار على المسلمين، ثم فرّق الله الأحزاب بريح، وانفضّ الحلف، وعادت المدينة سالمة.",
    ayahs: [
      {
        surah: 33,
        from: 9,
        to: 27,
        note: "آيات الأحزاب",
        noteEn: "The verses of al-Ahzab",
      },
    ],
    battles: [
      {
        slug: "khandaq",
        name: "غزوة الخندق",
        nameEn: "The Battle of the Trench",
      },
    ],
  },
  {
    slug: "hudaybiyah",
    titleEn: "The treaty of al-Hudaybiyah",
    periodEn: "Dhu al-Qadah, the sixth year",
    summaryEn:
      "The Muslims went out for Umrah and Quraysh turned them back at al-Hudaybiyah, and they pledged to the Prophet ﷺ under the tree, the pledge of Ridwan. The treaty was made with terms that looked harsh, Surah al-Fath came down, and it was a clear victory through which the call opened up.",
    order: 18,
    era: "medina",
    title: "صلح الحديبية",
    period: "ذو القعدة، السنة السادسة",
    summary:
      "خرج المسلمون للعمرة، فصدّتهم قريش عند الحديبية، وبايعوا النبي ﷺ بيعة الرضوان تحت الشجرة. تمّ الصلح بشروط قاسية في ظاهرها، ونزلت سورة الفتح، وكان فتحًا مبينًا انفتحت به الدعوة.",
    ayahs: [
      {
        surah: 48,
        from: 1,
        to: 3,
        note: "﴿إنا فتحنا لك فتحًا مبينًا﴾",
        noteEn: "﴿Indeed We have given you a clear victory﴾",
      },
    ],
  },
  {
    slug: "khaybar-and-mutah",
    titleEn: "Khaybar and Mutah",
    periodEn: "The seventh and eighth years",
    summaryEn:
      "Allah gave the Muslims Khaybar after al-Hudaybiyah, and the hope of the confederates that they could gather against them was cut off. At Mutah the army went out to meet the Byzantines, the three commanders were killed until Khalid ibn al-Walid took over and saved the army, and it was a prelude to greater conquests.",
    order: 19,
    era: "medina",
    title: "خيبر ومؤتة",
    period: "السنة السابعة والثامنة",
    summary:
      "فتح الله خيبر على المسلمين بعد الحديبية، فانقطع أمل الأحزاب في تجميعهم. وفي مؤتة، خرج الجيش لملاقاة الروم، واستُشهد القادة الثلاثة حتى تولّى خالد بن الوليد فأنقذ الجيش، وكانت مقدمة لفتوح أعظم.",
    battles: [
      { slug: "khaybar", name: "غزوة خيبر", nameEn: "The Battle of Khaybar" },
      { slug: "mu-tah", name: "غزوة مؤتة", nameEn: "The Battle of Mutah" },
    ],
  },
  {
    slug: "mecca-conquest",
    titleEn: "The conquest of Mecca",
    periodEn: "Ramadan, the eighth year",
    summaryEn:
      "Quraysh broke the term of the treaty, so the Prophet ﷺ entered Mecca with an army that could not be resisted, and he entered it humble on his mount, giving thanks to Allah. He forbade blood and property and pardoned its people with a general pardon, and then came Hunayn to settle the conquest.",
    order: 20,
    era: "medina",
    title: "فتح مكة",
    period: "رمضان، السنة الثامنة",
    summary:
      "نقضت قريش شرط الصلح، فدخل النبي ﷺ مكة بجيش لا يقاوم، ودخلها متواضعًا على راحلته شاكرًا لله. حرم الدم والمال وعفا عن أهلها عفوًا عامًا، ثم غزوة حنين بعدها لتثبيت الفتح.",
    ayahs: [
      {
        surah: 110,
        from: 1,
        to: 3,
        note: "سورة النصر عند جمهور المفسرين في فتح مكة",
        noteEn:
          "Surah al-Nasr, which most commentators place at the conquest of Mecca",
      },
    ],
    battles: [
      { slug: "hunayn", name: "غزوة حنين", nameEn: "The Battle of Hunayn" },
    ],
  },
  {
    slug: "tabuk-and-delegations",
    titleEn: "Tabuk and the delegations",
    periodEn: "The ninth year",
    summaryEn:
      "The Muslims went out to Tabuk in intense heat and with little to spend, there was no fighting, and the gain was in prestige and in security. Then the tribes of the Arabs came to Madinah one after another, so the year was called the Year of Delegations, and Abu Bakr led the people in Hajj.",
    order: 21,
    era: "medina",
    title: "تبوك والوفود",
    period: "السنة التاسعة",
    summary:
      "خرج المسلمون إلى تبوك في شدة الحر وجهد النفقة، فلم يكن قتال، وكان الفتح بالهيبة والأمن. ثم توافدت قبائل العرب على المدينة، فسُمي العام عام الوفود، وخرج أبو بكر رضي الله عنه بالناس في الحج.",
    ayahs: [
      {
        surah: 9,
        from: 117,
        to: 118,
        note: "آيات غزوة العسرة",
        noteEn: "The verses of the expedition of hardship",
      },
    ],
    battles: [
      { slug: "tabuk", name: "غزوة تبوك", nameEn: "The Battle of Tabuk" },
    ],
  },
  {
    slug: "farewell-and-death",
    titleEn: "The farewell Hajj and his death",
    periodEn: "The tenth and eleventh years",
    summaryEn:
      "The Prophet ﷺ performed the farewell Hajj with the Muslims who were with him and gave a sermon at Arafah that gathered the foundations of the religion and of rights. ﴿This day I have perfected for you your religion﴾ came down in that season, then he fell ill and returned to his Lord in Rabi al-Awwal of the eleventh year.",
    order: 22,
    era: "medina",
    title: "حجة الوداع والوفاة",
    period: "السنة العاشرة والحادية عشرة",
    summary:
      "حجّ النبي ﷺ حجّة الوداع بمن معه من المسلمين، وخطب فيهم بعرفة خطبة جامعة لأصول الدين والحقوق. نزل ﴿اليوم أكملت لكم دينكم﴾ في هذا الموسم، ثم مرض بعدها وانتقل إلى ربه في ربيع الأول سنة إحدى عشرة للهجرة.",
    ayahs: [
      {
        surah: 5,
        from: 3,
        to: 3,
        note: "﴿اليوم أكملت لكم دينكم﴾",
        noteEn: "﴿This day I have perfected for you your religion﴾",
      },
    ],
  },
];
