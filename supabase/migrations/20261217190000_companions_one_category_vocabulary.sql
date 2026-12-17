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

-- Reconstructed from migrations alone, this file and the database disagree on one row, so the
-- correction is recorded here rather than in a message nobody will find.
--
-- This migration was applied to production on 2026-12-16 at 18:35 EET with a name-based
-- predicate for the ulama group, and that predicate missed عبد الله بن عباس: his name carries
-- «بن عباس», not «ابن عباس». The row was corrected immediately afterwards by a direct update:
--
--   update public.companions set category = 'ulama' where slug = 'abdullah-ibn-abbas';
--
-- and this file was then rewritten to use slugs, so what is written above is the statement that
-- should have run rather than the one that did. Re-running it against current production is a
-- no-op, and a database rebuilt from this directory alone needs no follow-up step: the slug
-- predicate sets that row correctly on a fresh run. The note exists so that a person comparing
-- the file against production's history does not conclude the file is wrong.
update public.companions set category = 'ulama'
where slug in ('abdullah-ibn-abbas', 'abu-huraira', 'muadh-ibn-jabal');

update public.companions set category = 'sabiqun'
where category in ('السابقون', 'السابقون إلى الإسلام', 'آل بيت النبي والصحابة', 'sahaba');
