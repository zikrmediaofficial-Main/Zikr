/**
 * Items with no English page.
 *
 * Their /en URL redirects to the Arabic page, because the content behind them is Arabic and
 * an English address answering in Arabic tells the reader the wrong thing. The English tree
 * must not offer them as if they were translated.
 */
export const ARABIC_ONLY_HREFS: readonly string[] = ["/stories", "/lessons"];

export function isArabicOnlyHref(href: string): boolean {
  return ARABIC_ONLY_HREFS.includes(href);
}

/** Catalogue items a reader in this locale can actually open. */
export function catalogItemsForLocale(group: CatalogGroup, locale: "ar" | "en"): CatalogItem[] {
  if (locale !== "en") return group.items;
  return group.items.filter((item) => !isArabicOnlyHref(item.href));
}

export type CatalogItem = {
  href: string;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
  icon: string;
  tone: 'quran' | 'sunnah' | 'worship' | 'history' | 'media' | 'kids' | 'tools' | 'learning';
};

export type CatalogGroup = {
  id: string;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
  icon: string;
  items: CatalogItem[];
};

/**
 * The feed is its own place rather than an item inside a reading path.
 *
 * تيار draws from every section at once: a verse, a hadith, a dua, a seerah stage, a
 * recitation, a question. Filing it under one of the seven would misrepresent it and hide
 * it from the six it also serves, so it gets the one slot the platform uses for a place a
 * reader can reach.
 *
 * It carries the same build-time switch as the route: with NEXT_PUBLIC_TIYAR_FEED unset the
 * page answers 404, and the catalogue must not offer a link to a route that is off. The
 * literal form matters here because this module is imported by client components, where a
 * computed process.env lookup is not inlined.
 */
const TIYAR_ENABLED = process.env.NEXT_PUBLIC_TIYAR_FEED === "1";

const FEED_GROUP: CatalogGroup = {
  id: 'feed',
  ar: 'التيار',
  en: 'The Stream',
  descriptionAr: 'تيار واحد للذكر: كلمة، وحكاية، وصوت، وسؤال، بطاقة واحدة في كل شاشة.',
  descriptionEn: 'One stream of dhikr: a word, a story, a sound, a question, one card per screen.',
  icon: 'Newspaper',
  items: [
    {
      href: '/tiyar',
      ar: 'تيار الذكر',
      en: 'Tiyar al-Dhikr',
      descriptionAr: 'تمرير متصل بين آية وحديث ودعاء وسيرة وتلاوة وسؤال، كله من محتوى المنصة نفسه.',
      descriptionEn: 'A continuous scroll through verse, hadith, dua, seerah, recitation and questions, all from the platform\'s own content.',
      icon: 'Newspaper',
      tone: 'learning',
    },
  ],
};

export const SITE_CATALOG: CatalogGroup[] = [
  ...(TIYAR_ENABLED ? [FEED_GROUP] : []),
  {
    id: 'read',
    ar: 'اقرأ',
    en: 'Read',
    descriptionAr: 'مسار واحد للقراءة والحفظ: من المصحف إلى التفسير إلى وردك اليومي، ثم المكتبة.',
    descriptionEn: 'One path for reading and memorising: Mushaf, tafsir, your daily portion, then the library.',
    icon: 'BookOpenText',
    items: [
      { href: '/quran', ar: 'القرآن الكريم', en: 'Holy Quran', descriptionAr: 'سور وآيات مع القراءة والاستماع والتنقل.', descriptionEn: 'Surahs and verses with reading and listening.', icon: 'BookOpen', tone: 'quran' },
      { href: '/mushaf', ar: 'المصحف', en: 'Mushaf', descriptionAr: 'قراءة المصحف في تجربة مرجعية مريحة.', descriptionEn: 'A focused Mushaf reading experience.', icon: 'Library', tone: 'quran' },
      { href: '/tafsir', ar: 'التفسير', en: 'Tafsir', descriptionAr: 'فهم الآيات في سياقها مع الرجوع للمصادر.', descriptionEn: 'Study verses in context with source-aware references.', icon: 'SearchCheck', tone: 'quran' },
      { href: '/wird', ar: 'وردي', en: 'My Portion', descriptionAr: 'وردك اليومي وخطة حفظك وختمتك في صفحة واحدة.', descriptionEn: 'Your daily portion, memorisation plan and full-Quran reading in one place.', icon: 'CalendarCheck2', tone: 'learning' },
      { href: '/library', ar: 'المكتبة', en: 'Library', descriptionAr: 'المقالات التحريرية والمواد المعرفية المعتمدة في رفّين.', descriptionEn: 'Editorial articles and approved knowledge material on two shelves.', icon: 'BookMarked', tone: 'learning' },
    ],
  },
  {
    id: 'remember',
    ar: 'اذكر',
    en: 'Remember',
    descriptionAr: 'الأذكار والأدعية والتسبيح والحديث في منظومة واحدة.',
    descriptionEn: 'Adhkar, duas, tasbeeh and hadith in one connected space.',
    icon: 'Sparkles',
    items: [
      { href: '/adhkar', ar: 'الأذكار', en: 'Adhkar', descriptionAr: 'أذكار الصباح والمساء والنوم وما بعد الصلاة.', descriptionEn: 'Morning, evening, sleep and post-prayer remembrance.', icon: 'SunMoon', tone: 'worship' },
      { href: '/dua', ar: 'الأدعية', en: 'Duas', descriptionAr: 'أدعية مرتبة بحسب المواقف والاحتياج.', descriptionEn: 'Duas organized by situation and need.', icon: 'HeartHandshake', tone: 'worship' },
      { href: '/tasbeeh', ar: 'التسبيح', en: 'Tasbeeh', descriptionAr: 'عدادات عملية مع أهداف يومية محفوظة محليًا.', descriptionEn: 'Focused counters with locally persisted goals.', icon: 'CircleDot', tone: 'worship' },
      { href: '/hadith', ar: 'الحديث الشريف', en: 'Hadith', descriptionAr: 'قراءة الحديث مع معرفة الكتاب والمصدر.', descriptionEn: 'Hadith reading with source context.', icon: 'ScrollText', tone: 'sunnah' },
    ],
  },
  {
    id: 'worship',
    ar: 'اعبد',
    en: 'Worship',
    descriptionAr: 'مواقيت الصلاة والقبلة والزكاة والمواسم: رمضان والأعياد والمناسبات.',
    descriptionEn: 'Prayer times, Qibla, Zakat and the seasons: Ramadan, Eids and occasions.',
    icon: 'Compass',
    items: [
      { href: '/prayer-times', ar: 'مواقيت الصلاة', en: 'Prayer Times', descriptionAr: 'مواقيت اليوم والتنبيهات المرتبطة بالصلاة.', descriptionEn: 'Daily prayer times and reminders.', icon: 'Clock3', tone: 'worship' },
      { href: '/qibla', ar: 'القبلة', en: 'Qibla', descriptionAr: 'تحديد اتجاه القبلة من جهازك.', descriptionEn: 'Find the Qibla direction from your device.', icon: 'Navigation', tone: 'tools' },
      { href: '/zakat', ar: 'الزكاة', en: 'Zakat', descriptionAr: 'معلومات وأدوات مساعدة مرتبطة بالزكاة.', descriptionEn: 'Zakat information and support tools.', icon: 'Coins', tone: 'worship' },
      { href: '/occasions', ar: 'المواسم والأعياد', en: 'Seasons & Eids', descriptionAr: 'المناسبات الإسلامية والأعياد القادمة بمواعيدها وموادها.', descriptionEn: 'Upcoming Islamic occasions and Eids with their dates and material.', icon: 'CalendarDays', tone: 'worship' },
      { href: '/ramadan', ar: 'رمضان', en: 'Ramadan', descriptionAr: 'العشر الأواخر وليلة القدر وعيد الفطر وما أُعدّ لها.', descriptionEn: 'The last ten nights, Laylat al-Qadr and Eid al-Fitr with their material.', icon: 'MoonStar', tone: 'worship' },
    ],
  },
  {
    id: 'know',
    ar: 'اعرف',
    en: 'Know',
    descriptionAr: 'الأنبياء والصحابة والعلماء والسيرة والقصص والغزوات والفتوحات والدروس والمسابقات.',
    descriptionEn: 'Prophets, companions, scholars, seerah, stories, battles and conquests, lessons and competitions.',
    icon: 'Landmark',
    items: [
      { href: '/prophets', ar: 'الأنبياء', en: 'Prophets', descriptionAr: 'سير وقصص منظمة للقراءة والتعلم.', descriptionEn: 'Structured prophet stories and biographies.', icon: 'Star', tone: 'history' },
      { href: '/companions', ar: 'الصحابة', en: 'Companions', descriptionAr: 'تعريفات وسير ومواقف مختارة.', descriptionEn: 'Profiles and selected stories.', icon: 'Users', tone: 'history' },
      { href: '/stories', ar: 'القصص الإسلامية', en: 'Islamic Stories', descriptionAr: 'قصص مرتبة مع الفصل بين النص والتاريخ.', descriptionEn: 'Stories with clear source boundaries.', icon: 'BookMarked', tone: 'history' },
      { href: '/scholars', ar: 'العلماء', en: 'Scholars', descriptionAr: 'تراجم ومسارات علمية ومصادر.', descriptionEn: 'Biographies, fields and references.', icon: 'GraduationCap', tone: 'learning' },
      { href: '/battles', ar: 'الغزوات والفتوحات', en: 'Battles & Conquests', descriptionAr: 'خط زمني واحد للغزوات والفتوحات مع مادتها.', descriptionEn: 'One timeline for battles and conquests with their material.', icon: 'Shield', tone: 'history' },
      { href: '/seerah', ar: 'السيرة النبوية', en: 'Seerah', descriptionAr: '٢٢ مرحلة متصلة من المولد للوفاة بمصادرها.', descriptionEn: 'Twenty-two connected stages of the Prophet’s life, with sources.', icon: 'Route', tone: 'history' },
      { href: '/lessons', ar: 'الدروس', en: 'Lessons', descriptionAr: 'دروس مرتبة يبني كل درس على الذي قبله.', descriptionEn: 'Ordered lessons, each building on the one before.', icon: 'NotebookPen', tone: 'learning' },
      { href: '/competitions', ar: 'المسابقات', en: 'Competitions', descriptionAr: 'مسابقات إسلامية منشورة من لوحة التحكم.', descriptionEn: 'Islamic competitions published from the admin panel.', icon: 'Trophy', tone: 'learning' },
    ],
  },
  {
    id: 'listen',
    ar: 'اسمع',
    en: 'Listen',
    descriptionAr: 'القراء والراديو والصوتيات والتواشيح والشعر والفيديوهات.',
    descriptionEn: 'Reciters, radio, audio, tawasheeh and poetry, and video.',
    icon: 'Headphones',
    items: [
      { href: '/reciters', ar: 'القراء والتلاوات', en: 'Reciters', descriptionAr: 'مسار مخصص للقراء والتلاوات.', descriptionEn: 'Reciters and Quran recitations.', icon: 'AudioLines', tone: 'media' },
      { href: '/radio', ar: 'الراديو', en: 'Radio', descriptionAr: 'الاستماع المستمر للمواد الصوتية.', descriptionEn: 'Continuous audio listening.', icon: 'RadioTower', tone: 'media' },
      { href: '/audio', ar: 'الصوتيات', en: 'Audio', descriptionAr: 'مشغل موحد للمقاطع مع مصدر واضح.', descriptionEn: 'Unified audio library with source labels.', icon: 'Headphones', tone: 'media' },
      { href: '/tawasheeh', ar: 'التواشيح والشعر', en: 'Tawasheeh & Poetry', descriptionAr: 'التواشيح الدينية والشعر الإسلامي في مكان واحد.', descriptionEn: 'Devotional tawasheeh and Islamic poetry in one place.', icon: 'Music2', tone: 'media' },
      { href: '/videos', ar: 'الفيديوهات', en: 'Videos', descriptionAr: 'محتوى مرئي مرتب حسب الموضوع.', descriptionEn: 'Topic-organized video content.', icon: 'Video', tone: 'media' },
      { href: '/layl', ar: 'دقيقتين مع ليل', en: 'Two Minutes with Layl', descriptionAr: 'برنامج قصير عن القرآن والذكر والصلاة والأخلاق، بمصدر مكتوب لكل حلقة.', descriptionEn: 'A short programme on the Quran, remembrance, prayer and character, with a written source for every episode.', icon: 'MoonStar', tone: 'media' },
    ],
  },
  {
    id: 'kids',
    ar: 'الأطفال',
    en: 'Kids',
    descriptionAr: 'عالم الأطفال والألعاب والقصص والصوتيات والفيديوهات والتقدم.',
    descriptionEn: 'Kids world, games, stories, audio, video and progress.',
    icon: 'Sparkle',
    items: [
      { href: '/kids', ar: 'عالم الأطفال', en: 'Kids World', descriptionAr: 'مدخل واحد لمحتوى الأطفال.', descriptionEn: 'One entry point for kids content.', icon: 'Sparkle', tone: 'kids' },
      { href: '/kids/games', ar: 'الألعاب', en: 'Games', descriptionAr: 'ألعاب تعليمية وحركية وألغاز بتقدم موحد.', descriptionEn: 'Educational, arcade and puzzle games with shared progress.', icon: 'Gamepad2', tone: 'kids' },
      { href: '/kids/adventures', ar: 'القصص والأنشطة', en: 'Stories & Activities', descriptionAr: 'قصص تفاعلية ومسارات قصيرة.', descriptionEn: 'Interactive story adventures.', icon: 'MapPinned', tone: 'kids' },
      { href: '/kids/audio', ar: 'الصوتيات', en: 'Kids Audio', descriptionAr: 'صوتيات مناسبة للفئة العمرية.', descriptionEn: 'Age-aware audio content.', icon: 'AudioWaveform', tone: 'kids' },
      { href: '/kids/videos', ar: 'الفيديوهات', en: 'Kids Videos', descriptionAr: 'فيديوهات الأطفال المنشورة.', descriptionEn: 'Published kids videos.', icon: 'Video', tone: 'kids' },
      {
        href: '/kids/characters',
        ar: 'الشخصيات',
        en: 'Characters',
        descriptionAr: 'أوراق شخصيات المسلسلات: نور وقطتها فلفل، وسيف والبحر، وحكايات عم سالم، وفريق الصف، وليل.',
        descriptionEn: 'The cast sheets of the series: Nour and Filfil, Seeif and the Sea, Uncle Salem’s tales, the Class Team, and Layl.',
        icon: 'Users',
        tone: 'kids',
      },
      { href: '/kids/progress', ar: 'التقدّم والشارات', en: 'Progress & Badges', descriptionAr: 'تقدّم الطفل وشاراته ودليل الأسرة في صفحة واحدة.', descriptionEn: 'Progress, badges and the family guide in one page.', icon: 'Trophy', tone: 'kids' },
    ],
  },
  {
    id: 'mine',
    ar: 'أدواتي',
    en: 'My Tools',
    descriptionAr: 'البحث والمفضلة والمحفوظ بلا إنترنت والمواضيع والملف والإعدادات والرفيق الروحاني.',
    descriptionEn: 'Search, favourites, saved-for-offline, topics, profile, settings and the companion.',
    icon: 'Wrench',
    items: [
      { href: '/search', ar: 'البحث الشامل', en: 'Search', descriptionAr: 'ابحث في محتوى المنصة من مكان واحد.', descriptionEn: 'Search the platform from one place.', icon: 'Search', tone: 'tools' },
      { href: '/favorites', ar: 'المفضلة', en: 'Favorites', descriptionAr: 'ارجع إلى المواد التي حفظتها في مكان واحد.', descriptionEn: 'Return to the material you saved in one place.', icon: 'Star', tone: 'tools' },
      { href: '/offline-library', ar: 'المحفوظ بلا إنترنت', en: 'Saved Offline', descriptionAr: 'الوصول للمحتوى المحفوظ على جهازك دون اتصال.', descriptionEn: 'Content saved on your device without a connection.', icon: 'Download', tone: 'tools' },
      { href: '/topics', ar: 'المواضيع', en: 'Topics', descriptionAr: 'موضوعات تجمع المحتوى من كل الأقسام: الصبر، الرحمة، الأسرة، الرزق.', descriptionEn: 'Topics that gather content from every section: patience, mercy, family, provision.', icon: 'Layers3', tone: 'learning' },
      { href: '/profile', ar: 'الملف الشخصي', en: 'Profile', descriptionAr: 'بيانات حسابك وتفضيلاتك وتقدمك.', descriptionEn: 'Your account, preferences and progress.', icon: 'UserCircle2', tone: 'tools' },
      { href: '/settings', ar: 'الإعدادات', en: 'Settings', descriptionAr: 'اللغة والصوت والتنبيهات والمظهر.', descriptionEn: 'Language, audio, reminders and appearance.', icon: 'Settings2', tone: 'tools' },
      { href: '/spiritual-ai', ar: 'الرفيق الروحاني', en: 'Spiritual AI', descriptionAr: 'مساعد معرفي مع تنبيه إلى حدود الاستفادة.', descriptionEn: 'A source-aware knowledge assistant.', icon: 'Bot', tone: 'tools' },
    ],
  },
];

export const CATALOG_ITEMS = SITE_CATALOG.flatMap(group => group.items);

/**
 * Where a group's top-level link goes.
 *
 * A group with one item has no landing page worth a tap: the landing would carry one card
 * and nothing else to say, so the link goes straight to the item. The behaviour switches on
 * by itself when a group grows a second item, which is why it is a rule rather than a
 * special case for تيار.
 */
export function catalogGroupHref(group: CatalogGroup): string {
  return group.items.length === 1 ? group.items[0].href : `/sections/${group.id}`;
}

/**
 * The same rule for a surface that anchors into the sections directory rather than opening a
 * landing page: the home page's section card scrolls the directory to the group, which is
 * useless when the group holds one item, so the card goes to the item instead.
 */
export function catalogGroupAnchor(group: Pick<CatalogGroup, 'id' | 'items'>): string {
  return group.items.length === 1 ? group.items[0].href : `/sections#${group.id}`;
}

// Persist the original section IDs when a public URL moves. They are preference
// keys, not URLs. Keep the two library shelves independent: the former article
// index uses "articles"; the former library index still uses "library".
const SECTION_IDS_BY_ROUTE: Readonly<Record<string, string>> = {
  '/library': 'articles',
  '/library/knowledge': 'library',
  '/battles/conquests': 'conquests',
  '/wird/memorization': 'memorization',
  '/wird/plan': 'plans',
  '/tawasheeh/poetry': 'poetry',
};

export function getCatalogItemKey(href: string): string {
  return SECTION_IDS_BY_ROUTE[href] ?? href.split('/').filter(Boolean).join('-');
}

// Moved shelves keep their own visibility, even when absent from the top-level tree.
export const SECTION_SHELF_HREFS = Object.keys(SECTION_IDS_BY_ROUTE).filter((href) => href !== '/library');

export function getCatalogItem(href: string): CatalogItem | undefined {
  return CATALOG_ITEMS.find(item => item.href === href);
}

/**
 * Community and support paths.
 *
 * These pages are part of the platform but are not one of the seven reading
 * sections: they answer "who runs this" and "how do I reach them", so they are
 * linked from the footer and listed in the admin directory instead of taking a
 * slot in the primary navigation.
 */
export const COMMUNITY_CATALOG: CatalogGroup = {
  id: 'community',
  ar: 'المجتمع والدعم',
  en: 'Community & Support',
  descriptionAr: 'من نحن وكيف تتواصل معنا وأسئلة شائعة.',
  descriptionEn: 'Who we are, how to reach us and common questions.',
  icon: 'LifeBuoy',
  items: [
    { href: '/about', ar: 'عن المنصة', en: 'About', descriptionAr: 'من نحن وما الذي نقدمه.', descriptionEn: 'Who we are and what we offer.', icon: 'Info', tone: 'tools' },
    { href: '/contact', ar: 'اتصل بنا', en: 'Contact', descriptionAr: 'تواصل معنا واقترح أو أبلغ عن مشكلة.', descriptionEn: 'Reach us with a suggestion or a report.', icon: 'Mail', tone: 'tools' },
    { href: '/faq', ar: 'الأسئلة الشائعة', en: 'FAQ', descriptionAr: 'إجابات سريعة عن أكثر ما يُسأل.', descriptionEn: 'Quick answers to common questions.', icon: 'CircleHelp', tone: 'tools' },
    { href: '/knowledge', ar: 'المنهجية', en: 'Methodology', descriptionAr: 'كيف نختار المادة ونراجعها ونتحقق من مصادرها.', descriptionEn: 'How we choose, review and source our material.', icon: 'FileCheck2', tone: 'tools' },
  ],
};
