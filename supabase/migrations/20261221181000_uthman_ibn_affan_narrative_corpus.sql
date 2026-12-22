-- uthman-ibn-affan: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٢٧٧٨، ٣٦٩٨، ٣٦٩٩، ٤٩٨٧ (كتاب المناقب والفضائل والمغازي).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/uthman-ibn-affan.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'uthman-ibn-affan') then
    raise exception 'companion row uthman-ibn-affan is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$عثمان بن عفان رضي الله عنه، ثالث الخلفاء الراشدين، ومن السابقين إلى الإسلام، زوّجه النبي ﷺ ابنتيه رقية ثم أم كلثوم. حفر بئر رومة وجهّز جيش العسرة، وفي خلافته نُسخت المصاحف وأُرسل إلى كل أفق بمصحف. حاصره الناس في داره، فخطب فيهم يذكّرهم بما يعرفونه من سيرة النبي ﷺ فيه، ثم قُتل محاصرًا. وهذا المدخل يروي محطاته بإحالتها.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — مناقب عثمان وفضائله",
      "locator_ar": "أحاديث ٢٧٧٨، ٣٦٩٨، ٣٦٩٩، ٤٩٨٧",
      "url": "https://sunnah.com/bukhari:3698",
      "source_type": "hadith",
      "note_ar": "كل رقم مفتوح في جدول الحديث في الموقع نفسه."
    }
  ],
  "source_policy": "hadith_primary",
  "editorial_scope": "narrative_corpus_cited",
  "source_verified": true,
  "editorial_status": "published",
  "content_depth_version": 2
}$meta$::jsonb,
    updated_at = now()
where slug = 'uthman-ibn-affan';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'uthman-ibn-affan' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('a0c5565f-9b46-5934-9e8b-ed690c6f07e4', (select id from public.companions where slug = 'uthman-ibn-affan' limit 1), $t$رومة وجيش العسرة: حجّته يوم الحصار$t$, $te$The Well of Rumah and the Army of Hardship$te$, $b$لما حُوصر عثمان في داره أشرف على الناس فقال: «أنشدكم ولا أنشد إلا أصحاب النبي ﷺ، ألستم تعلمون أن رسول الله ﷺ قال: من حفر رومة فله الجنة؟ فحفرتها. ألستم تعلمون أنه قال: من جهّز جيش العسرة فله الجنة؟ فجهّزتهم». قال: فصدّقوه بما قال (صحيح البخاري، حديث ٢٧٧٨). فالشاهد في الحديث أنه احتجّ بعمل يعرفه أصحاب النبي ﷺ، لا بمنقبة رواها عن نفسه.$b$, $en$Under siege, Uthman reminded the Companions of two things the Prophet had promised Paradise for, and they confirmed he had done both.$en$, $st$البذل$st$, 1),
  ('57e365b9-0f90-5dc7-a41e-94ea32bd17b2', (select id from public.companions where slug = 'uthman-ibn-affan' limit 1), $t$ما عابه به أهل مصر، وجواب ابن عمر$t$, $te$The Three Accusations and Ibn Umar's Answer$te$, $b$جاء رجل من أهل مصر إلى ابن عمر فسأله: هل تعلم أن عثمان فرّ يوم أُحد؟ قال: نعم. قال: أتعلم أنه تغيّب عن بدر فلم يشهدها؟ قال: نعم. قال: أتعلم أنه تغيّب عن بيعة الرضوان؟ قال: نعم. فقال ابن عمر: «أما فراره يوم أُحد فأشهد أن الله عفا عنه وغفر له، وأما تغيبه عن بدر فإنه كانت تحته بنت رسول الله ﷺ وكانت مريضة»، وذكر عذرَه في بيعة الرضوان وأن النبي ﷺ بعثه إلى مكة (صحيح البخاري، حديث ٣٦٩٨). فالحديث يثبت الثلاثة وينقض الاستدلال بها، لأن الجواب في السبب لا في الإنكار.$b$, $en$A man from Egypt pressed Ibn Umar on three things held against Uthman, and got an answer to each.$en$, $st$الدفاع$st$, 2),
  ('ba1d485d-caee-50b2-a956-87ec158fe0e1', (select id from public.companions where slug = 'uthman-ibn-affan' limit 1), $t$أُحد ترجف بثلاثة$t$, $te$Uhud Trembled Under Three$te$, $b$صعد النبي ﷺ أُحُدًا ومعه أبو بكر وعمر وعثمان، فرجف الجبل، فقال: «اسكن أُحُد»، وقال: «فليس عليك إلا نبي وصدّيق وشهيدان» (صحيح البخاري، حديث ٣٦٩٩). وسمّى الحديث عثمان وعمر شهيدين قبل أن يُقتلا، وهو من أخبار ما أخبر به النبي ﷺ مما وقع بعده.$b$, $en$The mountain shook under the Prophet, Abu Bakr, Umar and Uthman, and was told to be still.$en$, $st$المنقبة$st$, 3),
  ('18d9edaa-b3a4-5164-9709-523eadb9f699', (select id from public.companions where slug = 'uthman-ibn-affan' limit 1), $t$نسخ المصاحف: «أدرك هذه الأمة»$t$, $te$The Copies of the Quran$te$, $b$قدم حذيفة بن اليمان على عثمان، وكان يغازي أهل الشام في فتح إرمينية وأذربيجان، فاختلفوا في القراءة، فأفزع ذلك حذيفة، فقال: «يا أمير المؤمنين، أدرك هذه الأمة قبل أن يختلفوا في الكتاب اختلاف اليهود والنصارى». فكتب عثمان إلى حفصة: «أرسلي إلينا بالصحف ننسخها في المصاحف ثم نردها إليك»، فأرسلت بها، فنسخوها، ثم ردّ الصحف إليها، وأرسل إلى كل أفق بمصحف مما نسخوا، وأمر بما سوى ذلك أن يحرق (صحيح البخاري، حديث ٤٩٨٧).$b$, $en$Hudhayfah's alarm at the dispute over recitation led Uthman to standardise the copies.$en$, $st$خدمة القرآن$st$, 4),
  ('a7329236-1bf1-5a0f-99a5-5767defc4e41', (select id from public.companions where slug = 'uthman-ibn-affan' limit 1), $t$الدروس: البذل قبل الخلافة، والصبر عند الحصار$t$, $te$Lessons$te$, $b$تُقرأ سيرة عثمان على أنها سيرة باذل قبل أن تكون سيرة خليفة: بئر يُشترى ويُوقف، وجيش يُجهَّز من المال، ومصحف يُنسخ ويُرسل إلى الآفاق. وفيها أن الحجة في الفتنة تُقام بالعمل المعروف لا بالخطابة: حين حُوصر لم يدفع عن نفسه بمنقبة يرويها، بل ذكّر أصحاب النبي ﷺ بما يعرفونه فصدّقوه. وفيها أدب ابن عمر في الجواب: لم ينكر ما قيل، بل بيّن سببه، فصار الخبر الذي يُعاب به عذرًا. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا، ولا تُنسب إلى عثمان ولا إلى أحد من السلف.$b$, $en$What his life teaches about giving before power, and about answering an accusation with a reason.$en$, $st$الدروس$st$, 5)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
