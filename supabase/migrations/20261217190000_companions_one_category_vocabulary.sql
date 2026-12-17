-- One vocabulary for the companions section, applied to every row.
--
-- The table held ten labels for sixteen people, and two pairs meant the same thing:
-- `sahaba` beside «الصحابة», and «السابقون» beside «السابقون إلى الإسلام». The first caliph was
-- filed under «الصحابة» rather than «الخلفاء الراشدون», because a free-text column lets every
-- import invent its own word. The code already speaks slugs (`khulafa`, `sabiqun`, `qada` in
-- src/features/companions/utils/companions.ts); the data never did.
--
-- Six slugs, and the label maps in the code carry the Arabic and English for all six:
--   khulafa  الخلفاء الراشدون   - the four caliphs, Abu Bakr included
--   mothers  أمهات المؤمنين
--   sabiqun  السابقون إلى الإسلام
--   qada     القادة
--   ulama    العلماء والرواة
--   ansar    الأنصار
--
-- Nothing is deleted: every row keeps a category, and the mapping is one-to-one with what the row
-- already said, except Abu Bakr, who moves from «الصحابة» to the caliphs where he belongs.

update public.companions set category = 'khulafa'
where category in ('الخلفاء الراشدون', 'الصحابة') and name_ar like 'أبو بكر%';

update public.companions set category = 'khulafa'
where category = 'الخلفاء الراشدون';

update public.companions set category = 'mothers'
where category = 'أمهات المؤمنين';

update public.companions set category = 'qada'
where category = 'القادة';

update public.companions set category = 'ansar'
where category = 'الأنصار وكتّاب الوحي';

update public.companions set category = 'ulama'
where slug in ('abdullah-ibn-abbas', 'abu-huraira', 'muadh-ibn-jabal');

update public.companions set category = 'sabiqun'
where category in ('السابقون', 'السابقون إلى الإسلام', 'آل بيت النبي والصحابة', 'sahaba');
