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

export const SITE_CATALOG: CatalogGroup[] = [
  {
    id: 'read',
    ar: 'اقرأ',
    en: 'Read',
    descriptionAr: 'مسار واحد للقراءة والسماع والحفظ: من المصحف إلى التفسير إلى الورد اليومي.',
    descriptionEn: 'One path for reading, listening and memorising: Mushaf, tafsir and the daily wird.',
    icon: 'BookOpenText',
    items: [
      { href: '/quran', ar: 'القرآن الكريم', en: 'Holy Quran', descriptionAr: 'سور وآيات مع القراءة والاستماع والتنقل.', descriptionEn: 'Surahs and verses with reading and listening.', icon: 'BookOpen', tone: 'quran' },
      { href: '/mushaf', ar: 'المصحف', en: 'Mushaf', descriptionAr: 'قراءة المصحف في تجربة مرجعية مريحة.', descriptionEn: 'A focused Mushaf reading experience.', icon: 'Library', tone: 'quran' },
      { href: '/tafsir', ar: 'التفسير', en: 'Tafsir', descriptionAr: 'فهم الآيات في سياقها مع الرجوع للمصادر.', descriptionEn: 'Study verses in context with source-aware references.', icon: 'SearchCheck', tone: 'quran' },
      { href: '/memorization', ar: 'الحفظ والتسميع', en: 'Memorization', descriptionAr: 'خطط حفظ ومراجعة وتسميع وتتبع التقدم.', descriptionEn: 'Memorization plans, review, recitation and progress.', icon: 'Brain', tone: 'learning' },
      { href: '/wird', ar: 'الورد اليومي', en: 'Daily Wird', descriptionAr: 'خطة يومية تجمع القراءة والمراجعة والاستمرارية.', descriptionEn: 'A daily rhythm for reading and review.', icon: 'CalendarCheck2', tone: 'learning' },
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
    descriptionAr: 'مواقيت الصلاة والقبلة والزكاة ورمضان والمناسبات.',
    descriptionEn: 'Prayer times, Qibla, Zakat, Ramadan and occasions.',
    icon: 'Compass',
    items: [
      { href: '/prayer-times', ar: 'مواقيت الصلاة', en: 'Prayer Times', descriptionAr: 'مواقيت اليوم والتنبيهات المرتبطة بالصلاة.', descriptionEn: 'Daily prayer times and reminders.', icon: 'Clock3', tone: 'worship' },
      { href: '/qibla', ar: 'القبلة', en: 'Qibla', descriptionAr: 'تحديد اتجاه القبلة من جهازك.', descriptionEn: 'Find the Qibla direction from your device.', icon: 'Navigation', tone: 'tools' },
      { href: '/zakat', ar: 'الزكاة', en: 'Zakat', descriptionAr: 'معلومات وأدوات مساعدة مرتبطة بالزكاة.', descriptionEn: 'Zakat information and support tools.', icon: 'Coins', tone: 'worship' },
      { href: '/ramadan', ar: 'رمضان', en: 'Ramadan', descriptionAr: 'مواعيد رمضان والعشر الأواخر وليلة القدر وعيد الفطر وما أُعدّ لها.', descriptionEn: 'When Ramadan, the last ten nights, Laylat al-Qadr and Eid fall, with material for each.', icon: 'MoonStar', tone: 'worship' },
      { href: '/occasions', ar: 'المناسبات والأعياد', en: 'Occasions & Eids', descriptionAr: 'المناسبات الإسلامية والأعياد المصرية القادمة مع موادها.', descriptionEn: 'Upcoming Islamic occasions and Egyptian holidays with their material.', icon: 'CalendarDays', tone: 'worship' },
    ],
  },
  {
    id: 'know',
    ar: 'اعرف',
    en: 'Know',
    descriptionAr: 'الأنبياء والصحابة والعلماء والقصص والغزوات والفتوحات والمقالات والمواضيع.',
    descriptionEn: 'Prophets, companions, scholars, stories, battles, conquests, articles and topics.',
    icon: 'Landmark',
    items: [
      { href: '/prophets', ar: 'الأنبياء', en: 'Prophets', descriptionAr: 'سير وقصص منظمة للقراءة والتعلم.', descriptionEn: 'Structured prophet stories and biographies.', icon: 'Star', tone: 'history' },
      { href: '/companions', ar: 'الصحابة', en: 'Companions', descriptionAr: 'تعريفات وسير ومواقف مختارة.', descriptionEn: 'Profiles and selected stories.', icon: 'Users', tone: 'history' },
      { href: '/stories', ar: 'القصص الإسلامية', en: 'Islamic Stories', descriptionAr: 'قصص مرتبة مع الفصل بين النص والتاريخ.', descriptionEn: 'Stories with clear source boundaries.', icon: 'BookMarked', tone: 'history' },
      { href: '/scholars', ar: 'العلماء', en: 'Scholars', descriptionAr: 'تراجم ومسارات علمية ومصادر.', descriptionEn: 'Biographies, fields and references.', icon: 'GraduationCap', tone: 'learning' },
      { href: '/battles', ar: 'الغزوات', en: 'Battles', descriptionAr: 'خط زمني ومادة تاريخية منظمة.', descriptionEn: 'Organized historical timelines.', icon: 'Shield', tone: 'history' },
      { href: '/seerah', ar: 'السيرة النبوية', en: 'Seerah', descriptionAr: '٢٢ مرحلة متصلة من المولد للوفاة بمصادرها.', descriptionEn: 'Twenty-two connected stages of the Prophet’s life, with sources.', icon: 'Route', tone: 'history' },
      { href: '/conquests', ar: 'الفتوحات', en: 'Conquests', descriptionAr: 'أحداث ومراحل تاريخية مرتبة.', descriptionEn: 'Historical events and periods.', icon: 'Map', tone: 'history' },
      { href: '/articles', ar: 'المقالات', en: 'Articles', descriptionAr: 'مكتبة تحريرية موسعة للقراءة والتعلم.', descriptionEn: 'A growing editorial library.', icon: 'Newspaper', tone: 'learning' },
      { href: '/topics', ar: 'المواضيع', en: 'Topics', descriptionAr: 'موضوعات تجمع المحتوى من كل الأقسام: الصبر، الرحمة، الأسرة، الرزق.', descriptionEn: 'Topics that gather content from every section: patience, mercy, family, provision.', icon: 'Layers3', tone: 'learning' },
    ],
  },
  {
    id: 'listen',
    ar: 'اسمع',
    en: 'Listen',
    descriptionAr: 'مكتبة الصوت والراديو والقراء والتواشيح والفيديوهات.',
    descriptionEn: 'Audio library, radio, reciters, tawasheeh and video.',
    icon: 'Headphones',
    items: [
      { href: '/audio', ar: 'مكتبة الصوت', en: 'Audio Library', descriptionAr: 'مشغل موحد للمقاطع مع مصدر واضح.', descriptionEn: 'Unified audio library with source labels.', icon: 'Headphones', tone: 'media' },
      { href: '/radio', ar: 'الراديو', en: 'Radio', descriptionAr: 'الاستماع المستمر للمواد الصوتية.', descriptionEn: 'Continuous audio listening.', icon: 'RadioTower', tone: 'media' },
      { href: '/reciters', ar: 'تلاوات القراء', en: 'Recitations', descriptionAr: 'مسار مخصص للقراء والتلاوات.', descriptionEn: 'Reciters and Quran recitations.', icon: 'AudioLines', tone: 'media' },
      { href: '/tawasheeh', ar: 'التواشيح', en: 'Tawasheeh', descriptionAr: 'مكتبة صوتية مستقلة.', descriptionEn: 'A dedicated devotional audio collection.', icon: 'Music2', tone: 'media' },
      { href: '/videos', ar: 'الفيديوهات', en: 'Videos', descriptionAr: 'محتوى مرئي مرتب حسب الموضوع.', descriptionEn: 'Topic-organized video content.', icon: 'Video', tone: 'media' },
    ],
  },
  {
    id: 'kids',
    ar: 'الأطفال',
    en: 'Kids',
    descriptionAr: 'عالم الأطفال والألعاب والمغامرات والصوتيات والتقدم.',
    descriptionEn: 'Kids world, games, adventures, audio and progress.',
    icon: 'Sparkle',
    items: [
      { href: '/kids', ar: 'عالم الأطفال', en: 'Kids World', descriptionAr: 'مدخل واحد لمحتوى الأطفال.', descriptionEn: 'One entry point for kids content.', icon: 'Sparkle', tone: 'kids' },
      { href: '/kids/games', ar: 'الألعاب', en: 'Games', descriptionAr: 'ألعاب تعليمية وحركية بتقدم موحد.', descriptionEn: 'Educational and arcade games.', icon: 'Gamepad2', tone: 'kids' },
      { href: '/kids/adventures', ar: 'المغامرات', en: 'Adventures', descriptionAr: 'قصص تفاعلية ومسارات قصيرة.', descriptionEn: 'Interactive story adventures.', icon: 'MapPinned', tone: 'kids' },
      { href: '/kids/audio', ar: 'صوتيات الأطفال', en: 'Kids Audio', descriptionAr: 'صوتيات مناسبة للفئة العمرية.', descriptionEn: 'Age-aware audio content.', icon: 'AudioWaveform', tone: 'kids' },
      { href: '/kids/achievements', ar: 'الإنجازات', en: 'Achievements', descriptionAr: 'تقدم الطفل ومكافآته.', descriptionEn: 'Progress and rewards.', icon: 'Trophy', tone: 'kids' },
    ],
  },
  {
    id: 'mine',
    ar: 'أدواتي',
    en: 'My Tools',
    descriptionAr: 'البحث والمفضلة والمكتبة الأوفلاين والملف والإعدادات والرفيق الروحاني.',
    descriptionEn: 'Search, favourites, offline library, profile, settings and the companion.',
    icon: 'Wrench',
    items: [
      { href: '/search', ar: 'البحث الشامل', en: 'Search', descriptionAr: 'ابحث في محتوى المنصة من مكان واحد.', descriptionEn: 'Search the platform from one place.', icon: 'Search', tone: 'tools' },
      { href: '/favorites', ar: 'المفضلة', en: 'Favorites', descriptionAr: 'ارجع إلى المواد التي حفظتها في مكان واحد.', descriptionEn: 'Return to the material you saved in one place.', icon: 'Star', tone: 'tools' },
      { href: '/offline-library', ar: 'المكتبة الأوفلاين', en: 'Offline Library', descriptionAr: 'الوصول للمحتوى المحفوظ دون اتصال.', descriptionEn: 'Saved content without a connection.', icon: 'Download', tone: 'tools' },
      { href: '/profile', ar: 'الملف الشخصي', en: 'Profile', descriptionAr: 'بيانات حسابك وتفضيلاتك وتقدمك.', descriptionEn: 'Your account, preferences and progress.', icon: 'UserCircle2', tone: 'tools' },
      { href: '/settings', ar: 'الإعدادات', en: 'Settings', descriptionAr: 'اللغة والصوت والتنبيهات والمظهر.', descriptionEn: 'Language, audio, reminders and appearance.', icon: 'Settings2', tone: 'tools' },
      { href: '/spiritual-ai', ar: 'الرفيق الروحاني', en: 'Spiritual AI', descriptionAr: 'مساعد معرفي مع تنبيه إلى حدود الاستفادة.', descriptionEn: 'A source-aware knowledge assistant.', icon: 'Bot', tone: 'tools' },
    ],
  },
];

export const CATALOG_ITEMS = SITE_CATALOG.flatMap(group => group.items);

export function getCatalogItemKey(href: string): string {
  return href.split('/').filter(Boolean).join('-');
}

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
  ],
};
