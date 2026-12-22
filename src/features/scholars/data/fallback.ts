import type { Scholar } from "@/features/scholars/types/scholars";

/**
 * The published scholars, as a snapshot of public.scholars.
 *
 * This file used to be a hand-written list of eight different scholars - Ibn Taymiyyah, Ibn
 * Qayyim, al-Albani and others - none of whom were in the table. A visitor whose read failed got
 * that list instead of the published rows, so /scholars showed eight complete-looking profiles and
 * the four imams who are actually published (Abu Hanifa, Malik, al-Shafi'i, Ahmad) answered 404,
 * because the page looks its slug up in whatever list the service returned.
 *
 * A fallback may only ever be a snapshot of the same dataset. Regenerate it with
 * scripts/generate-published-slugs.mjs and its rows, never by hand, and
 * scripts/tests/fallback-matches-published.test.mjs fails if a slug here is not published or a
 * published slug is missing.
 */
export const FALLBACK_SCHOLARS: Scholar[] = [
  {
    id: "2f1d1ee1-bcd4-45d3-8160-38d214499e8b",
    slug: "abu-hanifa",
    nameAr: "الإمام أبو حنيفة النعمان بن ثابت",
    nameEn: "Abu Hanifa",
    bioAr: "أبو حنيفة النعمان بن ثابت فقيه من الكوفة، ارتبط اسمه بتشكل المدرسة الحنفية التي أصبحت من أوسع المدارس الفقهية انتشارًا. عاش في القرن الثاني الهجري، وتتحدث المصادر عن عنايته بالفقه والنظر في النوازل وتكوين الطلاب، ومن أبرز من نقل مذهبه أبو يوسف ومحمد بن الحسن الشيباني. لا يصح أن تنسب إليه كل مسألة متأخرة في كتب المذهب بوصفها رأيه الشخصي؛ فالمذهب تطور عبر أجيال من أصحابه ومحرريه. كما أن تفاصيل حياته ومواقفه مع الولاة تختلف رواياتها، ولذلك تعرض الصفحة ما تدعمه الدراسات التاريخية وتترك مواضع الخلاف موضحة. دراسة أبي حنيفة تعطي مدخلًا لفهم نشأة الفقه المدرسي وطريقة أهل العراق في الاستدلال وعلاقة الفقيه بالواقع الاجتماعي والقضائي. المرجع الأكاديمي: Encyclopaedia Iranica، مادة Abu Hanifa، إلى جانب كتب طبقات الفقهاء.",
    bioEn: "A jurist and scholar from Kufa who lived in the first two Islamic centuries and is associated with the Hanafi school. This profile presents his historical and legal legacy with independent references rather than treating biography as a fatwa.",
    websiteUrl: "https://www.iranicaonline.org/articles/abu-hanifa-noman-b",
    published: true,
    createdAt: "2026-11-06 19:48:57.170734+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"field":"الفقه وأصوله","category":"متقدمين","references":[{"url":"https://www.iranicaonline.org/articles/abu-hanifa-noman-b","title_ar":"Encyclopaedia Iranica — أبو حنيفة","source_type":"academic"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "14cc1906-cc89-476f-8edd-94653ee17fa6",
    slug: "ahmad-ibn-hanbal",
    nameAr: "الإمام أحمد بن حنبل",
    nameEn: "Ahmad ibn Hanbal",
    bioAr: "أحمد بن حنبل إمام من أئمة الحديث والفقه، ولد في بغداد سنة 164هـ وتوفي سنة 241هـ. رحل في طلب الحديث وسمع من علماء الحجاز والعراق واليمن، واشتهر بجمع المسند المرتب على أسماء الصحابة. كان علمه قائمًا على العناية بالأثر والتحري في النقل، مع اجتهاد فقهي نقلته كتب أصحابه. عاصر محنة القول بخلق القرآن في العصر العباسي وثبت على موقفه، وأصبح ذلك جزءًا مهمًا من تاريخ العلاقة بين العلماء والسلطة. يجب عرض هذه المرحلة من خلال المصادر التاريخية وعدم إضافة حوارات من الذاكرة الشعبية. كما ينبغي التفريق بين روايات المسند وبين أحكام الإمام على الحديث؛ فليس كل حديث في المسند صحيحًا بالضرورة. المرجع الأكاديمي: Encyclopaedia Britannica، مادة Ahmad ibn Hanbal، ومصادر التراجم.",
    bioEn: "A scholar, hadith specialist, and jurist known for his attention to hadith and associated with the Hanbali school. His profile is historical and source-linked, without unattributed devotional sayings or legal rulings.",
    websiteUrl: "https://www.britannica.com/biography/Ahmad-ibn-Hanbal",
    published: true,
    createdAt: "2026-11-06 19:48:39.66918+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"category":"متقدمين","references":[{"url":"https://www.britannica.com/biography/Ahmad-ibn-Hanbal","title_ar":"موسوعة Britannica — أحمد بن حنبل","locator_ar":"Biography and legal school","source_type":"academic"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "6167165a-fe79-41ef-a962-48dea2d49822",
    slug: "al-nawawi",
    nameAr: "الإمام يحيى بن شرف النووي",
    nameEn: "Yahya ibn Sharaf al-Nawawi",
    bioAr: "يحيى بن شرف النووي فقيه ومحدث شافعي، ولد في نوى سنة 631هـ وانتقل إلى دمشق لطلب العلم، وتوفي سنة 676هـ. عُرف بالعبادة والانضباط العلمي والتصنيف، وترك مؤلفات صار لها أثر واسع في التعليم، منها رياض الصالحين، والأربعون النووية، وشرح صحيح مسلم، والمجموع في الفقه الشافعي. جمع في كتبه الأحاديث ورتبها وشرح معانيها، مع عناية بالفقه واللغة وآداب طالب العلم. ينبغي التفريق بين نص الحديث الذي يورده وبين شرح النووي أو ترجيحه؛ فالشرح اجتهاد عالم وليس جزءًا من الحديث. نسبة قول إليه تحتاج الرجوع إلى كتابه وموضعه، لا إلى مقتطفات الإنترنت. المرجع الأكاديمي: دراسة King's College London عن حياة النووي والحديث، إلى جانب كتبه المحققة.",
    bioEn: "A Shafi‘i jurist and hadith scholar of the seventh Islamic century, known for works in hadith and jurisprudence including Riyad al-Salihin and his commentary on Sahih Muslim. The profile is historical and source-linked.",
    websiteUrl: "https://kclpure.kcl.ac.uk/ws/files/2927554/503464.pdf",
    published: true,
    createdAt: "2026-11-06 19:48:57.170734+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"field":"الحديث والفقه","category":"متقدمين","references":[{"url":"https://kclpure.kcl.ac.uk/ws/files/2927554/503464.pdf","title_ar":"King's College London — دراسة حياة النووي والحديث","source_type":"academic"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "2637c8dd-db12-48d4-a4df-96aab08ee163",
    slug: "bukhari",
    nameAr: "الإمام محمد بن إسماعيل البخاري",
    nameEn: "Muhammad ibn Ismail al-Bukhari",
    bioAr: "محمد بن إسماعيل البخاري إمام حافظ من بخارى، ولد سنة 194هـ وتوفي سنة 256هـ. بدأ طلب الحديث مبكرًا، ورحل إلى عدد كبير من الأمصار، وجمع الروايات وقارن الأسانيد والمتون، واشتهر بكتابه الجامع الصحيح المعروف بصحيح البخاري. بوب الكتاب بأبواب فقهية تعكس اختياراته واستنباطاته، ولذلك لا تقتصر دراسته على قراءة المتون بل تشمل تراجم الأبواب وشروح العلماء. وله مؤلفات أخرى في التاريخ والرجال والآداب. صحة أحاديث الصحيح وفق منهج البخاري لا تعني أن كل تفسير أو شرح لاحق جزء من كلامه؛ فالمتن والباب والشرح مستويات مختلفة. تعرض الصفحة رحلته العلمية ومنهجه العام وأثره في خدمة السنة، مع إحالات إلى النصوص والشروح المعتمدة. المرجع: Britannica، مادة al-Bukhari، وصحيح البخاري وشروحه.",
    bioEn: "A Muslim hadith scholar renowned for collecting and critically selecting reports and for compiling al-Jami al-Sahih. The profile explains his scholarly legacy while directing readers to each hadith in its original location.",
    websiteUrl: "https://www.britannica.com/biography/al-Bukhari",
    published: true,
    createdAt: "2026-11-06 19:48:39.66918+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"category":"متقدمين","references":[{"url":"https://www.britannica.com/biography/al-Bukhari","title_ar":"موسوعة Britannica — البخاري","locator_ar":"Biography and hadith compilation","source_type":"academic"},{"url":"https://sunnah.com/bukhari","title_ar":"صحيح البخاري — النسخة المرجعية","locator_ar":"Collection index","source_type":"hadith"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "eecfc97b-974c-4ffa-a667-c89a8550d894",
    slug: "ibn-kathir",
    nameAr: "الحافظ ابن كثير",
    nameEn: "Isma‘il ibn Umar ibn Kathir",
    bioAr: "إسماعيل بن عمر بن كثير مفسر ومحدث ومؤرخ من علماء الشام في القرن الثامن الهجري، ارتبط اسمه بدمشق وبمدرسة الحديث والتفسير فيها. من أشهر آثاره تفسير القرآن العظيم، والبداية والنهاية، وكتب في الحديث والفضائل. في تفسيره يعتني بجمع الآيات المتعلقة بالموضوع، ثم يورد الأحاديث والآثار وأقوال السلف، مع تفاوت الروايات التي ينقلها؛ ولهذا لا يجوز التعامل مع كل خبر يذكره على أنه صحيح لمجرد وجوده في التفسير. يجب مراجعة تخريج الأحاديث وأحكام المحدثين على الأسانيد، والتمييز بين النص القرآني والتفسير والأخبار التاريخية. أثر ابن كثير واضح في الدراسات القرآنية والتاريخية، لكن قراءة أعماله تحتاج إلى طبعات محققة وفهم سياق عصره. المرجع: دراسة أكاديمية في White Rose/University of Leeds عن ابن كثير والتفسير، وكتب التراجم.",
    bioEn: "A Qur’anic exegete, hadith scholar, and historian associated with Damascus in the eighth Islamic century, known especially for his tafsir and works in hadith, history, and sira.",
    websiteUrl: "https://etheses.whiterose.ac.uk/id/eprint/548/1/uk_bl_ethos_496564.pdf",
    published: true,
    createdAt: "2026-11-06 19:48:57.170734+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"field":"التفسير والحديث والتاريخ","category":"متقدمين","references":[{"url":"https://etheses.whiterose.ac.uk/id/eprint/548/1/uk_bl_ethos_496564.pdf","title_ar":"University of Leeds/White Rose — دراسة ابن كثير والتفسير","source_type":"academic"},{"url":"https://dar-us-salam.com/authors/hafiz-ibn-kathir.htm","title_ar":"دار السلام — السيرة والأعمال","source_type":"reference"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "e2c30cf2-d1c1-436f-b51e-5f7e1faab4fc",
    slug: "ibn-taymiyya",
    nameAr: "تقي الدين أحمد بن تيمية",
    nameEn: "Taqi al-Din Ahmad Ibn Taymiyya",
    bioAr: "أحمد بن عبد الحليم بن تيمية عالم حنبلي ولد سنة 661هـ وتوفي سنة 728هـ، وانتقلت أسرته إلى دمشق في طفولته بعد اضطرابات التتار. برز في الحديث والفقه والتفسير والعقيدة والمناظرة، وترك مؤلفات ورسائل كثيرة جمعت لاحقًا في مجموع الفتاوى وغيره. من الكتب المشهورة المنسوبة إليه العقيدة الواسطية ودرء تعارض العقل والنقل ومنهاج السنة. عاش في زمن اضطراب سياسي وفكري، ودخل السجن أكثر من مرة، وتوفي في دمشق. ينبغي دراسة أقواله ضمن سياقها ومقارنة النقول بنصوص كتبه المحققة، وعدم أخذ عبارة مبتورة من الشبكات الاجتماعية بوصفها خلاصة مذهبه. اختلف العلماء والباحثون في عدد من آرائه؛ ومن الإنصاف عرض المسألة مع نسبتها إلى مصدرها وبيان وجود النقاش العلمي حولها. المراجع: Stanford Encyclopedia of Philosophy، وOxford Bibliographies، وكتب التراجم.",
    bioEn: "A Hanbali scholar from the Mamluk period, born in 1263 and died in 1328. Modern scholarship discusses his work in theology, law, method, and the issues of his time; this profile keeps those descriptions historical and source-linked.",
    websiteUrl: "https://plato.stanford.edu/entries/ibn-taymiyya/",
    published: true,
    createdAt: "2026-11-06 19:48:57.170734+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"field":"العقيدة والفقه والمنهج","category":"متقدمين","references":[{"url":"https://plato.stanford.edu/entries/ibn-taymiyya/","title_ar":"Stanford Encyclopedia of Philosophy — ابن تيمية","source_type":"academic"},{"url":"https://academic.oup.com/reference/62361/reference-article-abstract/554574605","title_ar":"Oxford Bibliographies — Ibn Taymiyya","source_type":"academic"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "55e60449-8694-4882-a153-3a69b90cf3e7",
    slug: "malik-ibn-anas",
    nameAr: "الإمام مالك بن أنس",
    nameEn: "Malik ibn Anas",
    bioAr: "مالك بن أنس إمام دار الهجرة وأحد أئمة الفقه، ولد في المدينة سنة 93هـ على المشهور وتوفي سنة 179هـ. نشأ في بيئة علمية وتلقى الحديث والفقه عن علماء المدينة، واشتهر بكتاب الموطأ الذي يجمع أحاديث وآثارًا وفقهًا عمليًا. تمثل طريقته عناية بعمل أهل المدينة وبالنصوص والآثار، لكن فهم منهجه لا يكون من جملة واحدة بل من قراءة الموطأ وشروح أصول مذهبه. روى عنه عدد كبير من الطلاب وانتشر المذهب المالكي في أقاليم متعددة. تذكر كتب التراجم مواقف له في التعليم والفتوى، وبعض القصص المتعلقة بمحنته تحتاج إلى إسناد قبل عرضها كوقائع قطعية. لا ينبغي وصف الموطأ بأنه كتاب حديث مجرد؛ فهو مصنف يجمع الحديث والفقه والآثار وفق ترتيب فقهي. المرجع: Britannica، مادة Malik ibn Anas، وفهرس الموطأ وشروحه.",
    bioEn: "A Medinan jurist and hadith scholar associated with the Maliki school and the Muwatta. This entry presents his contribution to law and hadith and links works to sources rather than attributing unverified quotations.",
    websiteUrl: "https://www.britannica.com/biography/Malik-ibn-Anas",
    published: true,
    createdAt: "2026-11-06 19:48:39.66918+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"category":"متقدمين","references":[{"url":"https://www.britannica.com/biography/Malik-ibn-Anas","title_ar":"موسوعة Britannica — مالك بن أنس","locator_ar":"Biography and legal school","source_type":"academic"},{"url":"https://sunnah.com/malik","title_ar":"الموطأ — فهرس الروايات","locator_ar":"Muwatta Malik index","source_type":"hadith"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
  {
    id: "93796dcf-bc40-42d7-8c21-fb7175e6632e",
    slug: "shafii",
    nameAr: "الإمام محمد بن إدريس الشافعي",
    nameEn: "Muhammad ibn Idris al-Shafi‘i",
    bioAr: "محمد بن إدريس الشافعي إمام من أئمة الفقه، ولد في غزة سنة 150هـ ونشأ بمكة، ثم رحل في طلب العلم إلى المدينة والعراق ومصر. تتلمذ على مالك بن أنس، واتصل بفقهاء العراق، وأسهم في صياغة علم أصول الفقه من خلال الرسالة، وله كتاب الأم في الفقه. اشتهر بجمع الدليل والنظر في دلالات اللغة وطرق الاستنباط، وتطور مذهبه بين مرحلتي العراق ومصر؛ ولذلك يميز العلماء بين القديم والجديد في بعض أقواله. لا تنسب إليه أبيات أو حكم مشهورة دون مصدر، ولا يختزل منهجه في شعار واحد. دراسة الشافعي تقدم صورة عن انتقال الفقه بين الأمصار وتطور أدوات الاستدلال. المرجع: Encyclopaedia Britannica، مادة Abu Abd Allah ash-Shafii، مع الرجوع إلى الرسالة والأم.",
    bioEn: "A major Muslim jurist and hadith scholar, founder of the Shafi‘i school, who contributed to the organization of legal methodology. Academic sources identify al-Risalah as a major work in legal reasoning; this is a historical profile, not a fatwa.",
    websiteUrl: "https://www.britannica.com/biography/Abu-Abd-Allah-ash-Shafii",
    published: true,
    createdAt: "2026-11-06 19:48:39.66918+00",
    updatedAt: "2026-12-14 09:40:35.925913+00",
    metadata: {"category":"متقدمين","references":[{"url":"https://www.britannica.com/biography/Abu-Abd-Allah-ash-Shafii","title_ar":"موسوعة Britannica — الشافعي","locator_ar":"Biography and Risalah","source_type":"academic"}],"review_status":"editorially_reviewed_source_links","editorial_scope":"academic_and_primary_source_linked","source_verified":true,"content_depth_version":1},
  },
];
