-- abu-bakr: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٦٧٩، ٣٠٩٢، ٣٦١٥، ٣٦٥٣، ٤٩٨٦، ٦٩٢٤ (أبواب الفضائل والمناقب والمغازي)، والقرآن الكريم التوبة ٤٠.
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/abu-bakr.json

begin;

update public.companions
set bio_ar = $bio$أبو بكر عبد الله بن أبي قحافة الصديق رضي الله عنه، أول الخلفاء الراشدين، وصاحب النبي ﷺ في الهجرة وثاني اثنين في الغار. جمع بين السبق إلى الإسلام والصدق والإنفاق في سبيل الله، وقدّمه النبي ﷺ في الصلاة في مرضه، فكان ذلك أول ما عُرف به من تقديمه على الناس. تولى الخلافة بعد وفاة النبي ﷺ فثبّت الأمة على الدين، وبدأ في جمع القرآن بعد مقتل القرّاء، وتوفي سنة ثلاث عشرة للهجرة. وهذا المدخل يروي محطاته بإحالتها.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — فضائل أبي بكر ومناقبه",
      "locator_ar": "أحاديث ٦٧٩، ٣٠٩٢، ٣٦١٥، ٣٦٥٣، ٤٩٨٦، ٦٩٢٤",
      "url": "https://sunnah.com/bukhari:3653",
      "source_type": "hadith",
      "note_ar": "كل رقم مفتوح في جدول الحديث في الموقع نفسه."
    },
    {
      "title_ar": "القرآن الكريم — سورة التوبة",
      "locator_ar": "الآية ٤٠",
      "url": "https://quran.com/9/40",
      "source_type": "quran",
      "note_ar": "أصل قرآني في خبر الغار."
    }
  ],
  "source_policy": "hadith_primary",
  "editorial_scope": "narrative_corpus_cited",
  "source_verified": true,
  "editorial_status": "published",
  "content_depth_version": 2
}$meta$::jsonb,
    updated_at = now()
where slug = 'abu-bakr';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'abu-bakr' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('e663523a-0986-5f26-8361-8bfe804ee922', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$الغار: «الله ثالثهما»$t$, $te$The Cave: Two, With God as Their Third$te$, $b$خرج النبي ﷺ وأبو بكر مهاجرَين إلى المدينة، فكانا في الغار. قال أبو بكر: «قلت للنبي ﷺ وأنا في الغار: لو أن أحدهم نظر تحت قدميه لأبصرنا»، فقال: «ما ظنك يا أبا بكر باثنين الله ثالثهما» (صحيح البخاري، حديث ٣٦٥٣). وسمّاه الله في كتابه ثاني اثنين، وفي تمام الآية قوله لصاحبه: لا تحزن إن الله معنا: ﴿ثَانِيَ اثْنَيْنِ إِذْ هُمَا فِي الْغَارِ﴾ [التوبة: ٤٠]. وفي حديث البراء بن عازب بطول القصة، وفيه خبر الرحلة وما لقيه أبو بكر فيها (صحيح البخاري، حديث ٣٦١٥).$b$, $en$In the cave on the way to Madinah, Abu Bakr feared for the Prophet and was told that God was with them.$en$, $st$الهجرة$st$, 1),
  ('03e7d224-0fdf-5f3f-bff7-baedabac9919', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$الصلاة: «مروا أبا بكر»$t$, $te$The Prayer: «Tell Abu Bakr to Lead»$te$, $b$في مرضه الذي مات فيه قال النبي ﷺ: «مروا أبا بكر يُصَلّي بالناس»، فقالت عائشة: «إن أبا بكر إذا قام في مقامك لم يُسمع الناس من البكاء»، فمُرّ عمر، فردّ النبي ﷺ الأمر إلى أبي بكر، فصلى بالناس (صحيح البخاري، حديث ٦٧٩). وفي الحديث أن النبي ﷺ لم يقبل تبديل من بدّله، وأن أبا بكر صلى بالناس في حياته ﷺ.$b$, $en$In his final illness the Prophet ordered that Abu Bakr lead the prayer.$en$, $st$التقديم$st$, 2),
  ('01130b9e-5254-531d-b319-47422c3d1156', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$الردة: «لأقاتلنّ من فرّق بين الصلاة والزكاة»$t$, $te$The Apostasy: Prayer and Zakah Are One$te$, $b$لما توفي النبي ﷺ واستُخلف أبو بكر وكفر من كفر من العرب، قال عمر: «كيف تقاتل الناس وقد قال رسول الله ﷺ: أمرت أن أقاتل الناس حتى يقولوا لا إله إلا الله، فمن قال لا إله إلا الله عصم مني ماله ونفسه إلا بحقه وحسابه على الله»؟ فقال أبو بكر: «والله لأقاتلنّ من فرّق بين الصلاة والزكاة» (صحيح البخاري، حديث ٦٩٢٤). فكان الخلاف بينهما في الفهم لا في الأصل، ورجع عمر إلى قول أبي بكر.$b$, $en$When tribes withheld the zakah, Abu Bakr refused to separate it from prayer, against Umar's first reading.$en$, $st$الخلافة$st$, 3),
  ('ad36c215-ef97-590c-9063-57409fc4d7d0', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$فدك: «لا نورث ما تركنا صدقة»$t$, $te$Fadak: The Prophet's Estate$te$, $b$سألت فاطمة رضي الله عنها أبا بكر بعد وفاة رسول الله ﷺ أن يقسم لها ميراثها مما أفاء الله على رسوله، فقال لها أبو بكر: «إن رسول الله ﷺ قال: لا نورث، ما تركنا صدقة»، فغضبت فاطمة بنت رسول الله ﷺ وهجرته (صحيح البخاري، حديث ٣٠٩٢). والحديث يثبت الخبر كما جرى، ويترك الحكم في المسألة لأهل العلم، ولا يُزاد عليه من التفاصيل ما ليس فيه.$b$, $en$Fatimah asked for her inheritance and Abu Bakr answered with the Prophet's own words about what he left.$en$, $st$الميراث$st$, 4),
  ('229d46c2-9866-520c-91c2-f7d0fc3f2004', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$جمع القرآن: أول من أمر به$t$, $te$Collecting the Quran$te$, $b$لما قُتل أهل اليمامة أرسل أبو بكر إلى زيد بن ثابت، فقال عمر: «إن القتل قد استحرّ يوم اليمامة بقرّاء القرآن»، وأشار بجمعه، فقال أبو بكر: «كيف تفعل شيئًا لم يفعله رسول الله ﷺ؟» ثم شرح الله صدره، فقال لزيد: «إنك رجل شاب عاقل لا نتهمك، وقد كنت تكتب الوحي لرسول الله ﷺ، فتتبع القرآن فاجمعه» (صحيح البخاري، حديث ٤٩٨٦). فكانت الصحف عند أبي بكر حتى توفاه الله، ثم عند عمر، ثم عند حفصة.$b$, $en$After the deaths of the reciters at Yamamah, Abu Bakr ordered Zayd ibn Thabit to collect the Quran.$en$, $st$خدمة القرآن$st$, 5),
  ('78024ad1-544e-5308-90d7-be18a977ceff', (select id from public.companions where slug = 'abu-bakr' limit 1), $t$الدروس: الصدق قبل الصحبة$t$, $te$Lessons$te$, $b$تُقرأ سيرة أبي بكر على أنها سيرة التصديق: صدّق النبي ﷺ قبل أن يجتمع الناس، وصحبه حين لم يكن معهما ثالث، وأنفق ماله، وثبت يوم ارتدّ من ارتدّ. وفيها أن الإمامة في الأزمات تُعرف بالتفاصيل لا بالخطب: صلاته بالناس في حياة النبي ﷺ، وقوله في الزكاة حين رجع إليه عمر، وأمره بجمع القرآن حين خشي ذهاب القرّاء. وفيها أن الخلاف بين الصحابة كان في الفهم لا في الاتباع، وأن الرجوع إلى الحق ليس نقصًا في القدر. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا، ولا تُنسب إلى أبي بكر ولا إلى أحد من السلف.$b$, $en$What his life teaches about truthfulness, restraint, and holding a community together.$en$, $st$الدروس$st$, 6)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
