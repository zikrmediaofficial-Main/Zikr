-- salman-al-farisi: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٣٩٤٦، ٣٩٤٧، ٦١٣٩ (كتاب المناقب والأدب).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/salman-al-farisi.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'salman-al-farisi') then
    raise exception 'companion row salman-al-farisi is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$سلمان الفارسي رضي الله عنه، من رام هرمز، تداولته الأيدي مملوكًا حتى وصل المدينة، ثم صار من أهل العلم والرأي، آخى النبي ﷺ بينه وبين أبي الدرداء، وقال له النبي ﷺ «صدق سلمان» حين قضى بين حق الرب وحق النفس وحق الأهل. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — مناقب سلمان ومؤاخاته لأبي الدرداء",
      "locator_ar": "أحاديث ٣٩٤٦، ٣٩٤٧، ٦١٣٩",
      "url": "https://sunnah.com/bukhari:6139",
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
where slug = 'salman-al-farisi';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'salman-al-farisi' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('9755c9f1-f686-5f2f-a8bc-6d9ae99dc821', (select id from public.companions where slug = 'salman-al-farisi' limit 1), $t$«أنا من رام هرمز»$t$, $te$From Ramhormoz$te$, $b$كان سلمان يقول عن نفسه: «أنا من رام هرمز» (صحيح البخاري، حديث ٣٩٤٧). وروى أبو عثمان أنه «تداوله بضعة عشر من ربٍّ إلى ربّ» (صحيح البخاري، حديث ٣٩٤٦)، أي أنه انتقل بين بضعة عشر مالكًا. فالحديثان لا يذكران القصة بطولها، لكنهما يثبتان أصلها: رجلٌ من بلاد فارس، بيع وانتقل من يدٍ إلى يد، ثم انتهى إلى المدينة.$b$, $en$His own answer about where he came from, and the report that he passed through many masters.$en$, $st$النسب$st$, 1),
  ('a561c6fb-3212-5794-9c5d-37d9bebc06a3', (select id from public.companions where slug = 'salman-al-farisi' limit 1), $t$المؤاخاة مع أبي الدرداء$t$, $te$Brotherhood with Abu al-Darda$te$, $b$«آخى النبي ﷺ بين سلمان وأبي الدرداء»، فزار سلمان أبا الدرداء، فرأى أم الدرداء متبذّلة، فقالت: أخوك أبو الدرداء ليس له حاجة في الدنيا. فجاء أبو الدرداء فصنع له طعامًا، فقال سلمان: كل فإني صائم، قال: ما أنا بآكلٍ حتى تأكل، فأكل. فلما كان الليل ذهب أبو الدرداء يقوم فقال له: نَم، فنام، ثم ذهب يقوم فقال: نَم، فلما كان آخر الليل قال سلمان: قم الآن، فصلّيا. فقال له سلمان: «إن لربك عليك حقًا، ولنفسك عليك حقًا، ولأهلك عليك حقًا، فأعط كل ذي حقٍّ حقه». فأتى النبي ﷺ فذكر ذلك له، فقال: «صدق سلمان» (صحيح البخاري، حديث ٦١٣٩).$b$, $en$The Prophet joined him in brotherhood with Abu al-Darda, and his visit became a lesson in giving each right its due.$en$, $st$المؤاخاة$st$, 2),
  ('b0ed5add-1c26-513b-b73e-0a0c40a606a0', (select id from public.companions where slug = 'salman-al-farisi' limit 1), $t$الدروس: العبودية التي لم تُذلّه$t$, $te$Lessons$te$, $b$تُقرأ سيرة سلمان على أن النسب لا يصنع الرجل: فارسيٌّ بيع بين الأيدي صار يُؤخذ برأيه. وأن العبادة لا تُبرئ من الحقوق، فقد ردّ سلمان على من ترك أهله للقيام، وحكم بين الحقوق حكمًا أقره النبي ﷺ بقوله: «صدق سلمان». وفي إقراره ﷺ فائدةٌ في المنهج: أن يُقبل الحق ممن جاء به، ولو كان حديث عهدٍ بالإسلام وأصحابه حوله. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What his life teaches about origin, about worship balanced with duty, and about whose judgement to trust in it.$en$, $st$الدروس$st$, 3)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
