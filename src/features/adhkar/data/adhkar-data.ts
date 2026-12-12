/**
 * The supplications, with the published English where one exists.
 *
 * The Arabic is the record and is never replaced. `textEn` is only filled in where the
 * Arabic on this site is the same supplication as the entry in Hisn al-Muslim (Fortress
 * of the Muslim) as published on sunnah.com; the text is that edition's, not a
 * translation written for this page, and `enSource` points at the entry. Where the
 * site's Arabic is an abridged form, or the phrase appears in several Hisn entries,
 * `textEn` stays null and the English page says the translation is not available yet
 * rather than showing English that says more or less than the Arabic beside it.
 */
export type AdhkarItem = {
  text: string;
  textEn: string | null;
  enSource: { label: string; url: string } | null;
  /** Set when the site's Arabic was extended to the full published entry, so the
   *  change is visible in the data rather than only in the diff. */
  extendedFrom?: string;
  count: number;
  reward: string;
  source: string | null;
  sourceUrl: string | null;
};

export type AdhkarCategoryKey = 'morning' | 'evening' | 'sleep' | 'wakeup' | 'afterPrayer';

export type AdhkarCategory = {
  title: string;
  titleEn: string;
  items: AdhkarItem[];
};

export const ADHKAR_CATEGORY_KEYS: AdhkarCategoryKey[] = ['morning', 'evening', 'sleep', 'wakeup', 'afterPrayer'];

export const adhkarData: Record<AdhkarCategoryKey, AdhkarCategory> = {
  morning: {
    title: "أذكار الصباح",
    titleEn: "Morning remembrance",
    items: [
      {
        text: "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ وَالْحَمْدُ لِلَّهِ، لاَ إِلَهَ إلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي هَذَا الْيَوْمِ وَخَيرَ مَا بَعْدَهُ، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي هَذَا الْيَوْمِ وَشَرِّ مَا بَعْدَهُ، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي القَبْر.",
        textEn: "We have entered a new day and with it all dominion is Allah's. Praise is to Allah. None has the right to be worshipped but Allah alone, Who has no partner. To Allah belongs the dominion, and to Him is the praise and He is Able to do all things. My Lord, I ask You for the goodness of this day and of the days that come after it, and I seek refuge in You from the evil of this day and of the days that come after it. My Lord, I seek refuge in You from laziness and helpless old age. My Lord, I seek refuge in You from the punishment of Hell-fire, and from the punishment of the grave.",
        enSource: { label: "Hisn al-Muslim 77 - sunnah.com", url: "https://sunnah.com/hisn/78" },
        extendedFrom: "Hisn al-Muslim 77",
        count: 1,
        reward: "من قالها حين يصبح فقد شكر يومه",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ",
        textEn: "O Allah, by You we enter the morning and by You we enter the evening, by You we live and by You we die, and to You is the Final Return.",
        enSource: { label: "Hisn al-Muslim 78 - sunnah.com", url: "https://sunnah.com/hisn/79" },
        count: 1,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ",
        textEn: "Allāhumma anta Rabbī lā ilāha illā ant, khalaqtanī wa anā `abduk, wa anā `alā `ahdika wa wa`dika mastaṭa`t, a`ūdhu bika min sharri mā ṣana`t, abū'u laka bi ni`matika `alay, wa abū'u bidhanbī faghfir lī fa'innahu lā yaghfirudh-dhunūba illā ant. O Allah, You are my Lord, there is none worthy of worship but You. You created me and I am your slave. I keep Your covenant, and my pledge to You so far as I am able. I seek refuge in You from the evil of what I have done. I admit to Your blessings upon me, and I admit to my misdeeds. Forgive me, for there is none who may forgive sins but You.",
        enSource: {"label": "Hisn al-Muslim 79 — sunnah.com", "url": "https://sunnah.com/hisn/80"},
        count: 1,
        reward: "من قاله موقنًا به في النهار ثم مات قبل المساء، أو في الليل ثم مات قبل الصباح، ورد في الحديث أنه من أهل الجنة",
        source: "صحيح البخاري 6306",
        sourceUrl: "https://sunnah.com/bukhari:6306",
      },
      {
        text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
        textEn: "Subḥānallāhi wa biḥamdih. Glory is to Allah and praise is to Him. (Recite one hundred times in Arabic).",
        enSource: {"label": "Hisn al-Muslim 91 — sunnah.com", "url": "https://sunnah.com/hisn/92"},
        count: 100,
        reward: "من قالها مئة مرة في اليوم حُطّت خطاياه وإن كانت مثل زبد البحر",
        source: "صحيح البخاري 6405",
        sourceUrl: "https://sunnah.com/bukhari:6405",
      },
      {
        text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
        textEn: "None has the right to be worshipped but Allah alone, Who has no partner. His is the dominion and His is the praise and He is Able to do all things.",
        enSource: { label: "Hisn al-Muslim 92 - sunnah.com", url: "https://sunnah.com/hisn/93" },
        count: 100,
        reward: "كانت له عدل عشر رقاب، وكتبت له مئة حسنة، ومحيت عنه مئة سيئة",
        source: null,
        sourceUrl: null,
      },
      {
        text: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
        textEn: "A`ūdhu bikalimāti-llāhit-tāmmāti min sharri mā khalaq. I seek refuge in the Perfect Words of Allah from the evil of what He has created. (Recite three times in Arabic in the evening.)",
        enSource: {"label": "Hisn al-Muslim 97 — sunnah.com", "url": "https://sunnah.com/hisn/98"},
        count: 3,
        reward: "لم يضره شيء في ذلك اليوم",
        source: null,
        sourceUrl: null,
      },
      {
        text: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ",
        textEn: "Bismillāhi ‘l-ladhī lā yaḍurru ma`a-smihi shay'un fil-'arḍi wa lā fis-samā' wa huwas-Samī `ul-`Alīm. In the Name of Allah, Who with His Name nothing can cause harm in the earth nor in the heavens, and He is the All-Hearing, the All-Knowing. (Recite three times in Arabic).",
        enSource: {"label": "Hisn al-Muslim 86 — sunnah.com", "url": "https://sunnah.com/hisn/87"},
        count: 3,
        reward: "ورد في الحديث أن من قاله ثلاث مرات صباحًا ومساءً لم يضره شيء",
        source: "سنن أبي داود 5088",
        sourceUrl: "https://sunnah.com/abudawud:5088",
      },
    ],
  },
  evening: {
    title: "أذكار المساء",
    titleEn: "Evening remembrance",
    items: [
      {
        text: "أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
        textEn: null,
        enSource: null,
        count: 1,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ",
        textEn: "O Allah, You bring us the end of the day as You bring us its beginning, You bring us life and you bring us death, and to You is our fate.",
        enSource: { label: "Hisn al-Muslim 78 - sunnah.com", url: "https://sunnah.com/hisn/79" },
        count: 1,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللّهُمَّ إِنِّي أسْأَلُكَ العَفْوَ وَالعافِيةَ في الدُّنْيا وَالآخِرَة ، اللّهُمَّ إِنِّي أسْأَلُكَ العَفْوَ وَالعافِيةَ في ديني وَدُنْيايَ وَأهْلي وَمالي ، اللّهُمَّ اسْتُرْ عوْراتي وَآمِنْ رَوْعاتي ، اللّهُمَّ احْفَظْني مِن بَينِ يَدَيَّ وَمِن خَلْفي وَعَن يَميني وَعَن شِمالي ، وَمِن فَوْقي ، وَأَعوذُ بِعَظَمَتِكَ أَن أُغْتالَ مِن تَحْتي",
        textEn: "O Allah, I seek Your forgiveness and Your protection in this world and the next. O Allah, I seek Your forgiveness and Your protection in my religion, in my worldly affairs, in my family and in my wealth. O Allah, conceal my secrets and preserve me from anguish. O Allah, guard me from what is in front of me and behind me, from my left, and from my right, and from above me. I seek refuge in Your Greatness from being struck down from beneath me.",
        enSource: { label: "Hisn al-Muslim 84 - sunnah.com", url: "https://sunnah.com/hisn/85" },
        extendedFrom: "Hisn al-Muslim 84",
        count: 1,
        reward: "كان النبي ﷺ لا يدعها صباحاً ومساءً",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَأَعُوذُ بِكَ مِنَ الْعَجْزِ وَالْكَسَلِ، وَأَعُوذُ بِكَ مِنَ الْجُبْنِ وَالْبُخْلِ، وَأَعُوذُ بِكَ مِنْ غَلَبَةِ الدَّيْنِ وَقَهْرِ الرِّجَالِ",
        textEn: null,
        enSource: null,
        count: 1,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ",
        textEn: "Bismillāhi ‘l-ladhī lā yaḍurru ma`a-smihi shay'un fil-'arḍi wa lā fis-samā' wa huwas-Samī `ul-`Alīm. In the Name of Allah, Who with His Name nothing can cause harm in the earth nor in the heavens, and He is the All-Hearing, the All-Knowing. (Recite three times in Arabic).",
        enSource: {"label": "Hisn al-Muslim 86 — sunnah.com", "url": "https://sunnah.com/hisn/87"},
        count: 3,
        reward: "ورد في الحديث أن من قاله ثلاث مرات صباحًا ومساءً لم يضره شيء",
        source: "سنن أبي داود 5088",
        sourceUrl: "https://sunnah.com/abudawud:5088",
      },
      {
        text: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْجُبْنِ وَالْبُخْلِ، وَضَلَعِ الدَّيْنِ، وَغَلَبَةِ الرِّجَالِ",
        textEn: "O Allah, I seek refuge in you from grief and sadness, from weakness and from laziness, from miserliness and from cowardice, from being overcome by debt and overpowered by men (i.e. others).",
        enSource: { label: "Hisn al-Muslim 121 - sunnah.com", url: "https://sunnah.com/hisn/122" },
        count: 1,
        reward: "",
        source: "صحيح البخاري 6369",
        sourceUrl: "https://sunnah.com/bukhari:6369",
      },
      {
        text: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
        textEn: "A`ūdhu bikalimāti-llāhit-tāmmāti min sharri mā khalaq. I seek refuge in the Perfect Words of Allah from the evil of what He has created. (Recite three times in Arabic in the evening.)",
        enSource: {"label": "Hisn al-Muslim 97 — sunnah.com", "url": "https://sunnah.com/hisn/98"},
        count: 3,
        reward: "لم يضره شيء في تلك الليلة",
        source: null,
        sourceUrl: null,
      },
    ],
  },
  sleep: {
    title: "أذكار النوم",
    titleEn: "Before sleep",
    items: [
      {
        text: "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا",
        textEn: "Bismika Allāhumma amūtu wa aḥyā. In Your Name, O Allah, I die and I live.",
        enSource: {"label": "Hisn al-Muslim 105 — sunnah.com", "url": "https://sunnah.com/hisn/106"},
        count: 1,
        reward: "",
        source: "صحيح البخاري 6324",
        sourceUrl: "https://sunnah.com/bukhari:6324",
      },
      {
        text: "اللَّهُمَّ قِنِي عَذَابَكَ يَوْمَ تَبْعَثُ عِبَادَكَ",
        textEn: "Allāhumma qinī `adhābaka yawma tab`athu `ibādak. O Allah,1 save me from Your punishment on the Day that You resurrect Your slaves.2",
        enSource: {"label": "Hisn al-Muslim 104 — sunnah.com", "url": "https://sunnah.com/hisn/105"},
        count: 3,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "سُبْحَانَ اللَّهِ (33) وَالْحَمْدُ لِلَّهِ (33) وَاللَّهُ أَكْبَرُ (34)",
        textEn: "Glory is to Allah (thirty-three times in Arabic), praise is to Allah (thirty-three times), Allah is the Most Great (thirty-four times)",
        enSource: { label: "Hisn al-Muslim 106 - sunnah.com", url: "https://sunnah.com/hisn/107" },
        count: 1,
        reward: "خير لكما من خادم",
        source: null,
        sourceUrl: null,
      },
      {
        text: "آية الكرسي: اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...",
        textEn: null,
        enSource: null,
        count: 1,
        reward: "لا يقربك شيطان حتى تصبح",
        source: null,
        sourceUrl: null,
      },
      {
        text: "قُلْ هُوَ اللَّهُ أَحَدٌ، والمعوذتين",
        textEn: null,
        enSource: null,
        count: 3,
        reward: "تكفيك من كل شيء",
        source: null,
        sourceUrl: null,
      },
    ],
  },
  wakeup: {
    title: "أذكار الاستيقاظ",
    titleEn: "On waking",
    items: [
      {
        text: "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ",
        textEn: "Alḥamdu lillāhil-ladhī 'aḥyānā ba`da mā 'amātanā wa 'ilayhin-nushūr. Praise is to Allah Who gives us life after He has caused us to die and to Him is the return.",
        enSource: {"label": "Hisn al-Muslim 1 — sunnah.com", "url": "https://sunnah.com/hisn/1"},
        count: 1,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "لا إلهَ إلاّ اللّهُ وَحْدَهُ لا شَريكَ له، لهُ المُلكُ ولهُ الحَمد، وهوَ على كلّ شيءٍ قدير، سُبْحانَ اللهِ، والحمْدُ لله، ولا إلهَ إلاّ اللهُ واللهُ أكبَر، وَلا حَولَ وَلا قوّة إلاّ باللّهِ العليّ العظيم، رَبِّ اغْفرْ لي",
        textEn: "There is none worthy of worship but Allah alone, Who has no partner, His is the dominion and to Him belongs all praise, and He is able to do all things. Glory is to Allah. Praise is to Allah. There is none worthy of worship but Allah. Allah is the Most Great. There is no might and no power except by Allah's leave, the Exalted, the Mighty. My Lord, forgive me.",
        enSource: { label: "Hisn al-Muslim 2 - sunnah.com", url: "https://sunnah.com/hisn/2" },
        extendedFrom: "Hisn al-Muslim 2",
        count: 1,
        reward: "غفرت ذنوبه وإن كانت مثل زبد البحر",
        source: null,
        sourceUrl: null,
      },
    ],
  },
  afterPrayer: {
    title: "أذكار بعد الصلاة",
    titleEn: "After the prayer",
    items: [
      {
        text: "أَسْتَغْفِرُ اللَّهَ",
        textEn: "I seek the forgiveness of Allah (three times).",
        enSource: { label: "Hisn al-Muslim 66 - sunnah.com", url: "https://sunnah.com/hisn/66" },
        count: 3,
        reward: "",
        source: "صحيح مسلم 591",
        sourceUrl: "https://sunnah.com/muslim:591",
      },
      {
        text: "اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ",
        textEn: "O Allah, You are Peace and from You comes peace. Blessed are You, O Owner of majesty and honor.",
        enSource: { label: "Hisn al-Muslim 66 - sunnah.com", url: "https://sunnah.com/hisn/66" },
        count: 1,
        reward: "",
        source: "صحيح مسلم 591",
        sourceUrl: "https://sunnah.com/muslim:591",
      },
      {
        text: "سُبْحَانَ اللَّهِ",
        textEn: null,
        enSource: null,
        count: 33,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "الْحَمْدُ لِلَّهِ",
        textEn: null,
        enSource: null,
        count: 33,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُ أَكْبَرُ",
        textEn: null,
        enSource: null,
        count: 33,
        reward: "",
        source: null,
        sourceUrl: null,
      },
      {
        text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
        textEn: "None has the right to be worshipped but Allah alone, Who has no partner. His is the dominion and His is the praise and He is Able to do all things.",
        enSource: { label: "Hisn al-Muslim 92 - sunnah.com", url: "https://sunnah.com/hisn/93" },
        count: 1,
        reward: "تمام المئة",
        source: null,
        sourceUrl: null,
      },
      {
        text: "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ",
        textEn: null,
        enSource: null,
        count: 1,
        reward: "",
        source: "سنن أبي داود 1522",
        sourceUrl: "https://sunnah.com/abudawud:1522",
      },
      {
        text: "اللَّهُمَّ لَا مَانِعَ لِمَا أَعْطَيْتَ وَلَا مُعْطِيَ لِمَا مَنَعْتَ وَلَا يَنْفَعُ ذَا الْجَدِّ مِنْكَ الْجَدُّ",
        textEn: "O Allah, there is none who can withhold what You give, and none may give what You have withheld; and the might of the mighty person cannot benefit him against You.",
        enSource: { label: "Hisn al-Muslim 67 - sunnah.com", url: "https://sunnah.com/hisn/67" },
        count: 1,
        reward: "",
        source: "صحيح البخاري — sunnah.com/bukhari/10/236",
        sourceUrl: null,
      },
      {
        text: "آية الكرسي",
        textEn: null,
        enSource: null,
        count: 1,
        reward: "لم يمنعه من دخول الجنة إلا الموت",
        source: null,
        sourceUrl: null,
      },
    ],
  },
};
