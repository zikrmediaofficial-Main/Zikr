-- Quarantine the scripture rows that carry U+FFFD, repair the editorial rows that carry it.
--
-- THE RULE THIS FILE IS BUILT ON, because it decides every line below:
--   scripture is quarantined and re-imported from source; editorial text is repaired with the
--   change shown.
-- A replacement character inside Quran or hadith text means the import lost a byte, and no one at
-- this end can say which letter was there. Inferring it would be writing scripture. So those rows
-- are unpublished - they leave the reader's surface and the offline pack - and are re-imported from
-- the source corpus instead. The narrative notes under prophets are our own editorial prose; the
-- sentence itself names the missing word in every case below, so those are repaired in place, with
-- the before and after written out here and nowhere inferred.
--
-- Found 2026-12-19 in the offline pack gate: CONTENT_INTEGRITY_CHECK_FAILED on hadith.json,
-- battles.json and prophets.json. 82 rows in total: 74 hadiths, 1 battle, 7 prophets notes
-- (9 letters across those 7, because two rows carry two).
--
-- Idempotent: the unpublish matches on id and only touches published rows, and every repair is
-- guarded by the exact broken fragment it replaces, so a second run changes nothing.
--
-- Rollback is the inverse: set published = true for the ids below, and run each replace() with its
-- arguments swapped.

-- 1. Scripture: unpublish, do not edit. 74 hadiths.
update public.hadiths
   set published = false,
       updated_at = now()
 where published is true
   and id in (
  '01ef0102-8066-4a8d-88e0-c8e64ec3f66b',
  '03f706ec-fcfa-4819-80f3-1baa1f81f4b7',
  '04ed4b87-a068-4eb2-9239-cdeab232e59a',
  '0a13e829-317b-4bee-b86c-599293450a43',
  '0abced8f-c6c5-4ea2-8d8e-0dfa3f25c7dd',
  '0b6d4b67-c07d-46b3-9133-f294a2ae7909',
  '0bf2181c-3942-49ce-90ad-522fdc5a3f8a',
  '0c4da033-d382-4a12-ace0-8e2ca63aeed9',
  '0cc78bbd-99e1-4884-91f6-2e96498645cf',
  '0e40e1c9-4269-4899-ba90-63ec3145c396',
  '12681555-654f-42b3-bb0f-c9af5a7bd7ad',
  '12fd0ebd-ce2a-4bd0-81e5-445ff6c324a8',
  '13e2cef5-dc63-4586-b40e-bdc08e1be15d',
  '1502571d-6b63-4b35-8933-fd448d210399',
  '1c25bb68-5668-405a-8707-588d34c29b40',
  '268b272b-a1e9-44e7-b807-ee83ceec6cbe',
  '29e383d3-9a51-4019-b2f5-9c94a880a080',
  '2be93b10-c19e-46f9-8401-335d76034018',
  '3060a3c8-5578-44ad-9379-c7232a4621fc',
  '3360bd6c-4cd1-4818-8420-d54f4b8a4a04',
  '33876484-4d81-4d59-ab57-c339a5e32a16',
  '356c4ba6-ca2a-4236-96cd-ec7f7146095f',
  '359bbc9a-99a9-4901-900f-66f4d41af395',
  '36491b91-4123-4ba2-9dc8-8548fd56eba5',
  '37e57762-5ecd-56c3-a299-b245c5b04d76',
  '413f32b5-6c5c-4556-a6de-21ffd354e871',
  '41d5ad45-3d0a-4ea8-9162-d5af11330f8b',
  '45a547c9-4881-4ca0-b788-04f0f2a3815e',
  '49d33601-dba4-4543-8a6e-94c2bb4d3dc9',
  '4bcc6e39-077b-4cfd-bfaa-33e05a14881a',
  '4d693b2a-e1b3-45e9-9914-5b026e1ef682',
  '56a0ad2b-d23e-4a86-8ea4-73a4bd74b98d',
  '5bb99345-f23b-41f8-8830-3d57f4b593b4',
  '5c8366fe-6cfc-4281-8c51-9d7b3e24accc',
  '5ceb6ae5-6af3-4d98-aecb-e4e1cf8cf143',
  '634a8f80-073a-4cfc-b0df-13fdf9c93e47',
  '64505d56-9056-44a6-ba9b-6b45c58884a3',
  '652902a1-a1a8-4538-8291-e90a7533a631',
  '6bf38429-acc2-481b-91d5-50cea8b949d1',
  '6c7ef171-46f1-4a73-8443-e19c5148c7ca',
  '6c81bb16-fb9b-44c3-97f4-a0dafb15a9c2',
  '774ae10f-09be-4ef9-9daa-77e3e6ceb2de',
  '7763a770-4737-41a7-af50-f5134683770d',
  '7af5c7f0-306c-4160-ac92-e786b639cf4b',
  '8efbd94b-02a8-4791-a14d-d8f6f0420fa1',
  '9075ef01-846e-4ffc-bade-52b6bfbf2ae8',
  '95f4afb8-116b-470b-9421-e87404deefdc',
  '972086de-b211-48c1-894b-6fd5cf021ccd',
  '9fb8b83b-2fda-4468-a572-5755841c8772',
  'a2d4acf9-5ee1-4e0f-bb7d-0612d93ae4fa',
  'a66c22d4-6554-5d6a-9241-2e2d5a2da3c6',
  'ab065d92-9e05-4cf5-a9e2-28434a44d26d',
  'b2753805-70c5-4621-9f1c-a277a2a5f3dc',
  'b6ef669f-6443-4195-997e-3bb226f135f2',
  'b821017a-2071-47f5-b1f2-1c2055b2fe12',
  'b89e3f11-d1b9-42ea-b6a4-4356dc80b4f6',
  'bdaa88a4-4ecd-442d-8551-944b1b70e659',
  'be8999db-124f-43f0-8ba9-a17c2427c334',
  'bf3d0d0c-e6c0-4000-9037-1b54b9b0331f',
  'c30fd86e-1068-4043-8220-f6714c3846d1',
  'c559ae87-d124-424e-a9cb-764ad59b1c00',
  'c886179f-bf31-4494-92bc-b105293b4c68',
  'd24bc5ce-0dde-4634-926c-9b19c8227d8c',
  'd52bf1e5-83ac-403c-aa78-5e3d017e4792',
  'd797b69d-9897-4adf-9133-c77bb2d3df53',
  'd899dfc7-12c8-4e09-9e09-a8e8868fb725',
  'e43313e3-250e-4f58-9350-cd32a5aaece4',
  'e53d8259-b302-40a0-ac06-a153b2333cd9',
  'e6fe7a63-34be-4a5f-97bf-7c40e5d2ca72',
  'e97816d5-127e-476d-8f08-337b4b432914',
  'e97f897b-a899-4614-bb7d-2fd454e637d7',
  'f0016cbe-a446-48b3-86a0-8de84b97372c',
  'f5b3c49b-5f6f-49d7-b37b-5f40aaddec88',
  'f7b09d28-8710-56ee-b7d7-1ffbe34b2b37'
);

-- 2. Scripture: unpublish, do not edit. 1 battle.
update public.battles
   set published = false
 where published is true
   and id in (
  'f497a455-d7e2-5752-921a-798386beac4c'
);

-- 3. Editorial: repair the narrative notes, each with the sentence that names the missing letter.

-- adam: أخبار هذا الفصل تُنقل بلا إسناد
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', '' || chr(65533) || chr(65533) || 'لفصل', 'الفصل')))
 where slug = 'adam'
   and position('' || chr(65533) || chr(65533) || 'لفصل' in metadata->>'narrative') > 0;

-- harun: سُجّل الاستثناء هنا
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'الاستث' || chr(65533) || chr(65533) || 'اء', 'الاستثناء')))
 where slug = 'harun'
   and position('الاستث' || chr(65533) || chr(65533) || 'اء' in metadata->>'narrative') > 0;

-- ibrahim: بأنه صلى فيه حين جاء معينًا للوط
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'ح' || chr(65533) || chr(65533) || 'ن جاء', 'حين جاء')))
 where slug = 'ibrahim'
   and position('ح' || chr(65533) || chr(65533) || 'ن جاء' in metadata->>'narrative') > 0;

-- ibrahim: عند صاحب «كتاب المبتدأ»
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', '«' || chr(65533) || chr(65533) || 'تاب المبتدأ', '«كتاب المبتدأ')))
 where slug = 'ibrahim'
   and position('«' || chr(65533) || chr(65533) || 'تاب المبتدأ' in metadata->>'narrative') > 0;

-- idris: والنبي الصالح
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'ال' || chr(65533) || chr(65533) || 'الح', 'الصالح')))
 where slug = 'idris'
   and position('ال' || chr(65533) || chr(65533) || 'الح' in metadata->>'narrative') > 0;

-- lut: الأول منقول عن مسمَّين بلا إسناد
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'الأول ' || chr(65533) || chr(65533) || 'نقول', 'الأول منقول')))
 where slug = 'lut'
   and position('الأول ' || chr(65533) || chr(65533) || 'نقول' in metadata->>'narrative') > 0;

-- musa: وعدد الطرق والتفصيلات ليست فيها
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'التفصيل' || chr(65533) || chr(65533) || 'ت ليست', 'التفصيلات ليست')))
 where slug = 'musa'
   and position('التفصيل' || chr(65533) || chr(65533) || 'ت ليست' in metadata->>'narrative') > 0;

-- musa: أنها تكسرت والله أعلم
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'وال' || chr(65533) || chr(65533) || 'ه أعلم', 'والله أعلم')))
 where slug = 'musa'
   and position('وال' || chr(65533) || chr(65533) || 'ه أعلم' in metadata->>'narrative') > 0;

-- salih: التي نصّ عليها القرآن
update public.prophets
   set metadata = jsonb_set(metadata, '{narrative}', to_jsonb(replace(metadata->>'narrative', 'ال' || chr(65533) || chr(65533) || 'رآن', 'القرآن')))
 where slug = 'salih'
   and position('ال' || chr(65533) || chr(65533) || 'رآن' in metadata->>'narrative') > 0;

-- 4. The file asserts its own outcome: if any replacement character survives in a published
--    scripture row or in a prophets note, this migration fails instead of reporting success.
do $$
declare
  v_had int;
  v_bat int;
  v_pro int;
begin
  select count(*) into v_had from public.hadiths where published is true and text_ar like '%' || chr(65533) || '%';
  select count(*) into v_bat from public.battles where published is true and (metadata::text like '%' || chr(65533) || '%');
  select count(*) into v_pro from public.prophets where metadata->>'narrative' like '%' || chr(65533) || '%';
  if v_had + v_bat + v_pro > 0 then
    raise exception 'replacement characters remain: hadiths %, battles %, prophets %', v_had, v_bat, v_pro;
  end if;
end $$;
