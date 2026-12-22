-- muadh-ibn-jabal: written against a named span, every station with its own locator.
--
-- Span: صحيح البخاري أحاديث ٢٨٥٦، ٣٧٥٨، ٤٣٤١ (كتاب الجهاد وفضائل الصحابة والتوحيد).
--
-- Every hadith was read in this site's own hadiths table before the prose was written,
-- and every «quote» and ﴿verse﴾ was checked against the stored text afterwards. A quote
-- that did not match stopped the migration from being generated.
--
-- Corpus file: content/narrative-corpus/companions/muadh-ibn-jabal.json

begin;

-- A migration that updates a row by slug and then inserts stories keyed on the
-- same slug does nothing, and reports success, if the row is not there: the update
-- matches nothing and the insert takes a null companion_id. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'muadh-ibn-jabal') then
    raise exception 'companion row muadh-ibn-jabal is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

insert into public.companions (id, name_ar, name_en, slug, bio_ar, bio_en, title_ar, category, order_num, published, metadata)
values ('03b462b7-5eac-5fad-b3d3-0f6968588865', $n$معاذ بن جبل$n$, $ne$Muadh ibn Jabal$ne$, 'muadh-ibn-jabal', $rbio$معاذ بن جبل رضي الله عنه، من الأنصار، من أعلم الصحابة بالحلال والحرام، بعثه النبي ﷺ إلى اليمن، وأخبر أن القرآن يُستقرأ من أربعة أحدهم معاذ، وأسَرّ إليه بكلمة في حق الله على عباده. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته.$rbio$, $rbe$Muadh ibn Jabal was one of the Ansar, and the Prophet named him among the four from whom the Qur'an should be taken. He was sent to Yemen with Abu Musa, and the reports preserved from him are instructions about teaching with ease and about giving each claim its due.$rbe$, $rt$من علماء الصحابة$rt$, 'ansar', 309, true, '{"editorial":true}'::jsonb)
on conflict (slug) do nothing;

update public.companions
set bio_ar = $bio$معاذ بن جبل رضي الله عنه، من الأنصار، من أعلم الصحابة بالحلال والحرام، بعثه النبي ﷺ إلى اليمن، وأخبر أن القرآن يُستقرأ من أربعة أحدهم معاذ، وأسَرّ إليه بكلمة في حق الله على عباده. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "editorial": true,
  "references": [
    {
      "title_ar": "صحيح البخاري — معاذ بن جبل في اليمن وفضائله",
      "locator_ar": "أحاديث ٢٨٥٦، ٣٧٥٨، ٤٣٤١",
      "url": "https://sunnah.com/bukhari:2856",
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
where slug = 'muadh-ibn-jabal';

delete from public.companion_stories
where companion_id = (select id from public.companions where slug = 'muadh-ibn-jabal' limit 1);

insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)
values
  ('8aaeed3f-c6af-58cd-b179-d50823a93e2e', (select id from public.companions where slug = 'muadh-ibn-jabal' limit 1), $t$رديف النبي ﷺ على حمارٍ يقال له عُفير$t$, $te$Riding Behind the Prophet$te$, $b$قال معاذ: «كنت رِدف النبي ﷺ على حمارٍ يقال له عُفير»، فقال: «يا معاذ، هل تدري حقّ الله على عباده وما حقّ العباد على الله؟» قال: قلت: الله ورسوله أعلم. قال: «فإن حقّ الله على العباد أن يعبدوه ولا يشركوا به شيئًا، وحقّ العباد على الله أن لا يعذّب من لا يشرك به شيئًا». فقلت: يا رسول الله، أفلا أبشّر به الناس؟ قال: «لا تبشّرهم فيتّكلوا» (صحيح البخاري، حديث ٢٨٥٦). ففي الحديث تعليمٌ على مركوبٍ في طريق، وأمانةٌ في كتمان ما لو شاع لاتُّكِل عليه.$b$, $en$The Prophet asked him about the right of Allah over His servants, then told him not to spread it.$en$, $st$التعليم$st$, 1),
  ('d45cc050-7d36-5c36-b72e-adcc86918095', (select id from public.companions where slug = 'muadh-ibn-jabal' limit 1), $t$إلى اليمن: «يسّرا ولا تعسّرا»$t$, $te$To Yemen$te$, $b$بعث رسول الله ﷺ أبا موسى ومعاذ بن جبل إلى اليمن، وبعث كل واحد منهما على مِخْلاف، وقال: «يسّرا ولا تعسّرا، وبشّرا ولا تنفّرا» (صحيح البخاري، حديث ٤٣٤١). وكان كل واحد منهما إذا سار في أرضه قريبًا من صاحبه أحدث به عهدًا وسلّم عليه، فجاء معاذ يسير على بغلته حتى انتهى إلى أبي موسى وهو جالس وقد اجتمع إليه الناس. فالحديث يثبت البعث، ويثبت أن الأمر بالقبول والتيسير كان مقرونًا بالسلطة لا منفصلًا عنها.$b$, $en$Sent with Abu Musa to Yemen, each over a district, with the instruction of ease and good tidings.$en$, $st$البعث$st$, 2),
  ('03a2e400-ed75-562a-a293-5621d63073c7', (select id from public.companions where slug = 'muadh-ibn-jabal' limit 1), $t$أحد الأربعة الذين يُستقرأ منهم القرآن$t$, $te$One of the Four Reciters$te$, $b$قال عبد الله بن عمرو: سمعت رسول الله ﷺ يقول: «استقرئوا القرآن من أربعة: من عبد الله بن مسعود» فبدأ به، «وسالم مولى أبي حذيفة، وأُبَيّ بن كعب، ومعاذ بن جبل». قال: لا أدري بدأ بأُبَيّ أو بمعاذ (صحيح البخاري، حديث ٣٧٥٨). والحديث يضع معاذًا في أربعةٍ بأعيانهم تُؤخذ عنهم القراءة، وهو أعلى ما يُقال في رجلٍ في هذا الباب.$b$, $en$The Prophet named him among four from whom the Qur'an should be taken.$en$, $st$المنقبة$st$, 3),
  ('a7a22d11-44e7-54ad-9a85-f29b26cecec5', (select id from public.companions where slug = 'muadh-ibn-jabal' limit 1), $t$الدروس: العلم أمانة ومسؤولية$t$, $te$Lessons$te$, $b$تُقرأ سيرة معاذ على ثلاثة أوجه: أن التعليم لا يحتاج منبرًا، فقد وقع على حمارٍ في طريق. وأن من أُعطي سلطةً أُمر بالتيسير قبل التبشير، فالعسف يُنفّر والناس لا تُقاد بالتشديد. وأن بعض العلم يُكتم عن العامة لا بخسًّا لهم، بل لأن في إذاعته مفسدةً في العمل؛ قال ﷺ: «لا تبشّرهم فيتّكلوا». وهذه الفقرة قراءة تحريرية لا خبرًا تاريخيًا.$b$, $en$What his life teaches about teaching on the move, about ease in authority, and about restraint in spreading knowledge.$en$, $st$الدروس$st$, 4)
on conflict (id) do update set
  title_ar = excluded.title_ar,
  title_en = excluded.title_en,
  content_ar = excluded.content_ar,
  content_en = excluded.content_en,
  story_type = excluded.story_type,
  order_num = excluded.order_num,
  updated_at = now();

commit;
