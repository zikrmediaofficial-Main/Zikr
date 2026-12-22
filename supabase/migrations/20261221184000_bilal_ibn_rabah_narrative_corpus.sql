-- bilal-ibn-rabah: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٦٠٥، ١١٤٩، ٣٧٥٤ (كتاب الأذان وفضائل الصحابة).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/bilal-ibn-rabah.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'bilal-ibn-rabah') then
    raise exception 'companion row bilal-ibn-rabah is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$بلال بن رباح رضي الله عنه، مؤذن رسول الله ﷺ، من السابقين إلى الإسلام، عُذّب في مكة على توحيده فثبت، وأعتقه أبو بكر. اختاره النبي ﷺ للأذان، وبقي مؤذنًا في حياته، وسمع النبي ﷺ دفّ نعليه في الجنة. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — أذان بلال وفضائله",
      "locator_ar": "أحاديث ٦٠٥، ١١٤٩، ٣٧٥٤",
      "url": "https://sunnah.com/bukhari:1149",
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
where slug = 'bilal-ibn-rabah';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'bilal-ibn-rabah' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('9fc72e9b-a466-510f-8a84-1476450763ce', (select id from public.companions where slug = 'bilal-ibn-rabah' limit 1), $t$الأذان: شفعًا وإقامةً$t$, $te$The Call to Prayer$te$, $b$قال أنس بن مالك: «أُمِر بلالٌ أن يشفع الأذان، وأن يُوتر الإقامة، إلا الإقامة» (صحيح البخاري، حديث ٦٠٥). فالحديث يثبت أن صيغة الأذان عنده ﷺ ضُبطت بأمرٍ لا باختيار المؤذن، وأن بلالًا كان الموكل بها في المدينة.$b$, $en$Bilal was ordered to double the adhan and to make the iqamah single.$en$, $st$الأذان$st$, 1),
  ('94b22b3f-cae9-52a6-8521-e7dbbf6d62c8', (select id from public.companions where slug = 'bilal-ibn-rabah' limit 1), $t$«دفّ نعليك في الجنة»$t$, $te$The Sound of His Sandals in Paradise$te$, $b$قال النبي ﷺ لبلال عند صلاة الفجر: «يا بلال، حدّثني بأرجى عمل عملته في الإسلام، فإني سمعت دفّ نعليك بين يديّ في الجنة». قال بلال: «ما عملت عملًا أرجى عندي أني لم أتطهّر طهورًا في ساعة ليل أو نهار إلا صليت بذلك الطهور ما كُتب لي أن أصلي» (صحيح البخاري، حديث ١١٤٩). فالجواب لم يكن في موقفٍ عظيم ولا في خبرٍ يُروى، بل في طهورٍ يتكرر في الليل والنهار.$b$, $en$At dawn prayer the Prophet asked Bilal which deed he hoped most for, having heard his footsteps in Paradise.$en$, $st$المنقبة$st$, 2),
  ('cdeb67e0-05af-5d75-b701-7b50a6ce1b34', (select id from public.companions where slug = 'bilal-ibn-rabah' limit 1), $t$«أعتق سيّدنا»$t$, $te$He Freed Our Master$te$, $b$كان عمر بن الخطاب يقول: «أبو بكر سيّدنا، وأعتق سيّدنا»، يعني بلالًا (صحيح البخاري، حديث ٣٧٥٤). والحديث يثبت عتقه على يد أبي بكر، ويثبت ما كان لبلال في نفوس الصحابة من المنزلة، حتى سمّاه الخليفة سيّدًا بعد أن كان مملوكًا.$b$, $en$Umar's words about Abu Bakr freeing Bilal, in a report from Jabir.$en$, $st$العتق$st$, 3),
  ('e0cb31fa-30e6-571c-a775-f134edf34984', (select id from public.companions where slug = 'bilal-ibn-rabah' limit 1), $t$الدروس: العبودية لله وحدها$t$, $te$Lessons$te$, $b$تُقرأ سيرة بلال على أنها سيرة من لم يملك من الدنيا شيئًا فملك نفسه: عُذّب على كلمة التوحيد فثبت، ثم صار مؤذن النبي ﷺ، ثم سمّاه خليفةُ رسول الله ﷺ سيّدًا. وفيها أن الأجر ليس في المنصب: سُئل عن أرجى عمله فلم يذكر موقفًا ولا صحبةً، بل طهورًا وصلاة. وفيها أن الأذان عبادةٌ مضبوطة لا ذوق شخصي، وأن من أُمر بشيء في الدين لم يزد فيه برأيه. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What his life teaches about steadfastness under torture and about the deed that raises a person.$en$, $st$الدروس$st$, 4)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
