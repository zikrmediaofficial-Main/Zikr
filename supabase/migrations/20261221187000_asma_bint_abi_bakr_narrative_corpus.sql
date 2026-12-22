-- asma-bint-abi-bakr: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٢٦٢٠، ٣٩٠٥، ٥٩٣٥ (كتاب الهجرة والأدب والمناقب).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/asma-bint-abi-bakr.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'asma-bint-abi-bakr') then
    raise exception 'companion row asma-bint-abi-bakr is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

insert into public.companions (id, name_ar, name_en, slug, bio_ar, bio_en, title_ar, category, order_num, published, metadata)
values ('6fcb1fbc-88c3-5fb8-9035-f79d4cb4ffc0', $n$أسماء بنت أبي بكر$n$, $ne$Asma bint Abi Bakr$ne$, 'asma-bint-abi-bakr', $rbio$أسماء بنت أبي بكر الصديق رضي الله عنها، أخت عائشة، من أوائل من أسلم بمكة، شهدت تجهيز النبي ﷺ وأبيها للهجرة فقطعت نطاقها لتربط به الجراب فسُمّيت ذات النطاقين، وروت عن النبي ﷺ في صلة الأم المشركة وفي أحكام النساء. وهذا المدخل يروي ما ثبت من محطاتها في الصحيح بإحالته.$rbio$, $rbe$Asma bint Abi Bakr was among the earliest Muslims in Makkah and the sister of Aisha. She prepared the Prophet and her father for the hijrah and cut a piece from her girdle to tie their provision bag, which is why she is called Dhat al-Nitaqayn, and she narrated rulings on keeping ties with a non-Muslim mother and on questions women brought to the Prophet.$rbe$, $rt$ذات النطاقين$rt$, 'sabiqun', 310, true, '{"editorial":true}'::jsonb)
on conflict (slug) do nothing;

update public.companions
set bio_ar = $bio$أسماء بنت أبي بكر الصديق رضي الله عنها، أخت عائشة، من أوائل من أسلم بمكة، شهدت تجهيز النبي ﷺ وأبيها للهجرة فقطعت نطاقها لتربط به الجراب فسُمّيت ذات النطاقين، وروت عن النبي ﷺ في صلة الأم المشركة وفي أحكام النساء. وهذا المدخل يروي ما ثبت من محطاتها في الصحيح بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — أسماء بنت أبي بكر في الهجرة وصلتها لأمها",
      "locator_ar": "أحاديث ٢٦٢٠، ٣٩٠٥، ٥٩٣٥",
      "url": "https://sunnah.com/bukhari:2620",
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
where slug = 'asma-bint-abi-bakr';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'asma-bint-abi-bakr' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('7a79146d-2e9b-5684-8ae5-4f273b1fd6e8', (select id from public.companions where slug = 'asma-bint-abi-bakr' limit 1), $t$ذات النطاقين: ليلة الهجرة$t$, $te$The Two Girdles$te$, $b$قالت عائشة في خبر الهجرة: «فجهّزناهما أحثّ الجهاز، وصنعنا لهما سفرةً في جراب، فقطعت أسماء بنت أبي بكر قطعةً من نطاقها فربطت به على فم الجراب، فبذلك سُمّيت ذات النطاق» (صحيح البخاري، حديث ٣٩٠٥). فالخبر لا يجعل لها موقفًا في القتال ولا في الولاية، بل يجعل لها يدًا في التجهيز: قطعة قماشٍ من ثوبها ربطت بها زاد الطريق، وصار ذلك اسمها الذي تُعرف به.$b$, $en$She cut her girdle to tie the provision bag for the Prophet and her father, and that is how she got her name.$en$, $st$الهجرة$st$, 1),
  ('bac67aea-bdde-599e-9d30-7a5f37f12504', (select id from public.companions where slug = 'asma-bint-abi-bakr' limit 1), $t$«صِلي أمك»$t$, $te$Keep Ties with Your Mother$te$, $b$قالت أسماء: «قدمت عليّ أمي وهي مشركة في عهد رسول الله ﷺ، فاستفتيت رسول الله ﷺ، قلت: إن أمي قدمت وهي راغبة، أفأصل أمي؟ قال: نعم، صلي أمك» (صحيح البخاري، حديث ٢٦٢٠). والحديث يثبت أن الصلة لا تُقطع بالخلاف في الدين، وأن البرّ هنا لم يُعلَّق بإسلام الأم.$b$, $en$Her mother came to her as a polytheist, and the Prophet told her to keep the tie.$en$, $st$الصلة$st$, 2),
  ('c2f5dbe1-4fb8-5323-8053-4d43a3ec6a4d', (select id from public.companions where slug = 'asma-bint-abi-bakr' limit 1), $t$من فقه النساء: روايتها عن الوصل$t$, $te$Narrating Rulings for Women$te$, $b$روت أسماء أن امرأة جاءت إلى رسول الله ﷺ فقالت: إني أنكحت ابنتي، ثم أصابها شكوى فتمرّق رأسها، وزوجها يستحثّني بها، أفأصل رأسها؟ «فسبّ رسول الله ﷺ الواصلة والمستوصلة» (صحيح البخاري، حديث ٥٩٣٥). فليست روايتها في بابٍ واحد، بل في أبوابٍ تسأل عنها النساء، وهي تنقل الجواب كما سمعته لا كما يهواه السائل.$b$, $en$A woman asked about joining her daughter's hair, and Asma carried the Prophet's answer.$en$, $st$الرواية$st$, 3),
  ('44173f99-a7aa-5035-b596-d1945f81f754', (select id from public.companions where slug = 'asma-bint-abi-bakr' limit 1), $t$الدروس: البرّ قبل الخلاف، والأمانة في النقل$t$, $te$Lessons$te$, $b$تُقرأ سيرة أسماء على وجهين: أن الصلة والبرّ لا يسقطان بالاختلاف في الدين، فقد أُمرت أن تصل أمها المشركة. وأن من حمل علمًا حمل أمانته: نقلت الجواب الذي فيه تسبيبٌ لمن سألت عن الوصل، ولم تُلِنْه. وفي اسمها نفسه درسٌ صغير: أن التاريخ يحفظ الأعمال الصغيرة إذا كانت في موضعها. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What her life teaches about duty to a non-Muslim parent and about carrying a ruling honestly.$en$, $st$الدروس$st$, 4)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
