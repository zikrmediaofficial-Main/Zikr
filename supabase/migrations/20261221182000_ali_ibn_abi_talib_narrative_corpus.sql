-- ali-ibn-abi-talib: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٣٠٠٩، ٣٧٠١، ٣٧٠٢، ٤٤١٦ (كتاب المغازي والمناقب).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/ali-ibn-abi-talib.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'ali-ibn-abi-talib') then
    raise exception 'companion row ali-ibn-abi-talib is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$علي بن أبي طالب رضي الله عنه، ابن عم النبي ﷺ وزوج ابنته فاطمة، ورابع الخلفاء الراشدين. ربّاه النبي ﷺ في بيته، وكان من أوائل من أسلم من الصبيان، وشهد المشاهد كلها إلا تبوك فقد استخلفه النبي ﷺ على المدينة. أعطاه النبي ﷺ الراية يوم خيبر، وقال له في تبوك ما قال. وهذا المدخل يروي ما ثبت من محطاته في الصحيحين بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — مناقب علي وفضائله ومغازيه",
      "locator_ar": "أحاديث ٣٠٠٩، ٣٧٠١، ٣٧٠٢، ٤٤١٦",
      "url": "https://sunnah.com/bukhari:3701",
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
where slug = 'ali-ibn-abi-talib';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'ali-ibn-abi-talib' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('5a499280-dd11-5f95-abbd-a7447fec35a0', (select id from public.companions where slug = 'ali-ibn-abi-talib' limit 1), $t$خيبر: الرمد والراية$t$, $te$Khaybar: The Sore Eyes and the Banner$te$, $b$كان عليّ قد تخلّف عن النبي ﷺ في خيبر وكان به رمد، فقال: أنا أتخلّف عن رسول الله ﷺ؟ فخرج فلحق بالنبي ﷺ (صحيح البخاري، حديث ٣٧٠٢). فلما كان يوم الفتح قال النبي ﷺ: «لأعطينّ الراية غدًا رجلًا يفتح الله على يديه»، فبات الناس يدوكون ليلتهم أيّهم يُعطاها، فلما أصبحوا قال: «أين عليّ بن أبي طالب؟» قالوا: يشتكي عينيه. «فأرسلوا إليه فأتوني به»، فلما جاء بصق في عينيه ودعا له، «فبرأ حتى كأن لم يكن به وجع»، فأعطاه الراية (صحيح البخاري، حديث ٣٧٠١).$b$, $en$Ali stayed behind with inflamed eyes, followed the Prophet, and was called for when the banner was to be given.$en$, $st$المغازي$st$, 1),
  ('4303085b-4817-5be4-ab7c-fbfd102b04d7', (select id from public.companions where slug = 'ali-ibn-abi-talib' limit 1), $t$«يحبّ الله ورسوله»$t$, $te$One Who Loves God and His Messenger$te$, $b$قال النبي ﷺ يوم خيبر: «لأعطينّ الراية غدًا رجلًا يُفتح على يديه، يُحبّ الله ورسوله، ويُحبّه الله ورسوله»، فبات الناس ليلتهم أيّهم يُعطاها، فغدوا كلهم يرجوها (صحيح البخاري، حديث ٣٠٠٩). والحديث يبيّن أن الاختيار لم يكن على قرعة ولا على سابقة يُدّعى بها، بل على وصف ذكره النبي ﷺ قبل أن يُسمّي صاحبه.$b$, $en$The Prophet's words on the banner at Khaybar, and how the Companions spent the night hoping for it.$en$, $st$المنقبة$st$, 2),
  ('47144928-34ca-5966-93dc-c6bc61e20dd7', (select id from public.companions where slug = 'ali-ibn-abi-talib' limit 1), $t$تبوك: «بمنزلة هارون من موسى»$t$, $te$Tabuk: The Place of Harun$te$, $b$خرج رسول الله ﷺ إلى تبوك واستخلف عليًّا، فقال: «أتخلّفني في الصبيان والنساء؟» قال: «ألا ترضى أن تكون منّي بمنزلة هارون من موسى، إلا أنه ليس نبيّ بعدي» (صحيح البخاري، حديث ٤٤١٦). وفي حديث آخر بلفظ: «أما ترضى أن تكون منّي بمنزلة هارون من موسى» (صحيح البخاري، حديث ٣٧٠٦). فالاستخلاف الذي ظنّه عليٌّ نقصًا بيّن النبي ﷺ أنه موضع اختصاص لا تهميش.$b$, $en$Left behind over Madinah, Ali was told what his place beside the Prophet was.$en$, $st$الاستخلاف$st$, 3),
  ('10de926d-3fb9-58c8-b8ab-ef18e0c8d60d', (select id from public.companions where slug = 'ali-ibn-abi-talib' limit 1), $t$الدروس: الاختيار بالوصف لا بالدعوى$t$, $te$Lessons$te$, $b$تُقرأ هذه المحطات على أنها سيرة رجل اختاره النبي ﷺ بالوصف قبل أن يسمّيه: محبةٌ لله ورسوله، وفتحٌ على يديه. وفيها أن العذر لا يمنع الحضور: كان به رمد فتخلّف، فخرج فلحق. وفيها أن الاستخلاف ليس تهميشًا، وأن النبي ﷺ فسّر لعليّ ما ظنّه نقصًا حتى رضي. ولا يدخل هذا المدخل في خلاف ما جرى بعده، لأن ذلك باب آخر يحتاج مصادره ووزنه، وما ثبت هنا محطات في حياة النبي ﷺ لا في الفتنة. وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What these reports teach about being chosen, and about accepting a place that looks smaller than it is.$en$, $st$الدروس$st$, 4)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
