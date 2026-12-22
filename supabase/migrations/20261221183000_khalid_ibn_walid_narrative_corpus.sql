-- khalid-ibn-walid: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٣٠٦٣، ٣٠٦٧، ٣٧٥٧ (كتاب المغازي والجهاد).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/khalid-ibn-walid.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'khalid-ibn-walid') then
    raise exception 'companion row khalid-ibn-walid is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$خالد بن الوليد رضي الله عنه، القائد الذي أسلم بعد الحديبية، وأمّره النبي ﷺ في غير موضع، وسمّاه سيفًا من سيوف الله حين أخذ الراية يوم مؤتة بعد مقتل الأمراء الثلاثة. قاد المسلمين في حروب الردة والفتوح، وعُرف بحسن التدبير في القتال. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته، ولا يدخل في تفاصيل المعارك التي لا تُقرأ صفحاتها هنا.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — مغازي خالد ومناقبه",
      "locator_ar": "أحاديث ٣٠٦٣، ٣٠٦٧، ٣٧٥٧",
      "url": "https://sunnah.com/bukhari:3757",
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
where slug = 'khalid-ibn-walid';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'khalid-ibn-walid' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('59eef378-14f0-5648-bdca-b3dac4c28db1', (select id from public.companions where slug = 'khalid-ibn-walid' limit 1), $t$مؤتة: الراية بعد ثلاثة$t$, $te$Mu'tah: The Banner After Three$te$, $b$نعى النبي ﷺ زيدًا وجعفرًا وابن رواحة للناس قبل أن يأتيهم خبرهم، فقال: «أخذ الراية زيد فأُصيب، ثم أخذ جعفر فأُصيب، ثم أخذ ابن رواحة فأُصيب» وعيناه تذرفان، «حتى أخذ سيف من سيوف الله حتى فتح الله عليهم» (صحيح البخاري، حديث ٣٧٥٧). فالثناء هنا جاء بعد الخبر لا قبله، وجاء بلفظ يصف الفعل لا النسب.$b$, $en$The Prophet announced the deaths of Zayd, Ja'far and Ibn Rawahah before the news came, and named the one who took the banner after them.$en$, $st$المغازي$st$, 1),
  ('72966af0-b94e-558b-a459-8867d4400d05', (select id from public.companions where slug = 'khalid-ibn-walid' limit 1), $t$«عن غير إمرة»$t$, $te$Without Being Appointed$te$, $b$في حديث أنس بن مالك أن النبي ﷺ قال في خطبته: «أخذ الراية زيد فأُصيب، ثم أخذها جعفر فأُصيب، ثم أخذها عبد الله بن رواحة فأُصيب، ثم أخذها خالد بن الوليد عن غير إمرة ففُتح عليه» (صحيح البخاري، حديث ٣٠٦٣). وفي اللفظ فائدتان: أن الإمارة لم تكن عهدًا مكتوبًا له، وأن الفتح نُسب إلى الله لا إلى الرجل.$b$, $en$In the same report, Khalid took the banner without an appointment, and God opened the way through him.$en$, $st$القيادة$st$, 2),
  ('6034ef16-0091-5fbf-a3b6-6b10c8017013', (select id from public.companions where slug = 'khalid-ibn-walid' limit 1), $t$ردّ العبد: حكم بعد النبي ﷺ$t$, $te$Returning the Slave$te$, $b$قال ابن عمر: أبق عبدٌ له فلحق بالروم، فظهر عليهم المسلمون، فردّه عليه خالد بن الوليد بعد النبي ﷺ (صحيح البخاري، حديث ٣٠٦٧). وفي الحديث عملٌ إداريّ صغير يبيّن أن القائد كان ينفّذ في الأموال والحقوق لا في القتال وحده، وأن الحكم استمرّ بعد النبي ﷺ على ما كان عليه.$b$, $en$A slave of Ibn Umar's fled to the Romans; after the Muslims prevailed, Khalid returned him.$en$, $st$الحكم$st$, 3),
  ('6e545658-7736-5fe1-8439-2ee9dbafee00', (select id from public.companions where slug = 'khalid-ibn-walid' limit 1), $t$الدروس: القيادة التي تُذكر بالفعل$t$, $te$Lessons$te$, $b$تُقرأ سيرة خالد في هذه المحطات على أنها سيرة رجل عُرف بفعله: أخذ الراية حين سقط حملتها، ونُسب الفتح إلى الله، وأعاد حقًّا لصاحبه بعد النبي ﷺ. وفيها أن القيادة قد تُلتقط في ساعة الحاجة بغير عهد، وأن اللقب الذي أعطاه النبي ﷺ («سيف من سيوف الله») جاء بعد موتٍ رآه النبي ﷺ قبل أن يصل الخبر، فليس شهادةً من الرجل لنفسه. ولا يدخل هذا المدخل في تفاصيل وقائعه في الردة والفتوح، لأنها تحتاج صفحاتها ومصادرها. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What these reports teach about leadership that is described by what it did, not by what it claimed.$en$, $st$الدروس$st$, 4)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
