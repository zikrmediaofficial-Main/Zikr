-- A request row that cites a verse must say what it plays. At INSERT, not at publish.
--
-- On 2026-12-18 the request row for بدر (7d877d47) was created with every recitation field null -
-- recitationSourceId, audioUrl, reciterSource, reciterCode, hasRecitation - and nothing refused it.
-- The film was held at dispatch, which is why it was held rather than published wrong, but a row
-- that cannot say what it plays should not exist. On 2026-12-20 the same shape was found on 33 live
-- rows that cited scripture and declared nothing, and on a TTS film citing 49:6 under category
-- "other" that the recitation gate never saw because the gate keyed on a category label.
--
-- The rights work is fail-closed at build and at publish and was open at creation. This closes the
-- creation door for the rows where the question is sharpest: a row whose content cites a verse.
--
-- SCOPE, deliberately narrow, and counted before writing.
--
-- The rule fires only when content names a verse - sourceId matching quran:SSS:AAA, or surahId with
-- ayahNumber. A row that cites no verse passes untouched: adhkar, promos, prophet stories with no
-- verse, and every non-scripture film. That is the smallest set containing both known defects.
--
-- The first draft refused any row with no recitation declaration. That would have refused every
-- insert from every writer that does not yet set one, which is most of them, on the day it shipped -
-- the same mistake the source trigger's own header records: a guard wider than the writers produces
-- an outage, and an outage is worse than the gap it closes.
--
-- WHAT THIS DOES NOT COVER, and read this before assuming the table is guarded:
--
--   * A row that carries no verse citation and no recitation declaration. A quran-category row with
--     no surahId, ayahNumber or quran: source is not in scope. The render still refuses it, and the
--     publish gate still holds it.
--   * Updates. A row created correctly and edited afterwards to remove its declaration is not
--     refused here; nothing in the repository does that, and a trigger on UPDATE would fire on the
--     worker's own claim and status writes. What would close it: a second trigger on UPDATE OF
--     content, scoped to the content column specifically rather than to the row, so the worker's
--     claim and status writes still pass and a rewrite of the declaration does not. Named here so
--     the next person sees a hole with a fix rather than assuming the guard is complete. It becomes
--     a real defect the first time a writer starts editing content, and not before.
--   * The manual episode placement writer sets its declaration at composition (see
--     src/features/social/services/manual-episode-placement.ts), which refuses before it inserts.
--     This trigger is the backstop for every other writer, not a replacement for that one.
--   * A row that cites no verse but still plays a recitation. That shape is outside this guard
--     entirely, and the narration gate is what covers it: a narration that speaks a verse the row
--     does not claim. This is not a recitation guard on the table; it is a guard on the rows where
--     the question is sharpest, and the header says so rather than leaving it to be assumed.
--
-- INTERFACE, for the narration and verse-gate work, so the two checks read one fact rather than two
-- notions of what a row says it plays. A row "declares its recitation" when content carries any of:
--
--   recitationSourceId : a non-empty string, the approved source id from the register
--   hasRecitation      : exactly true or false, lowercase or any case; a boolean, not a string of prose
--   recitationChapters : a JSON array of surah numbers
--
-- and "cites a verse" when content carries sourceId or source_id matching ^quran:[0-9]{1,3}:[0-9]{1,3}$,
-- or both surahId and ayahNumber as digit strings. The narration check should key on the same two
-- predicates rather than inventing its own; src/features/videos/services/recitation-approval.ts
-- already exports citesScripture() for the same purpose on the TypeScript side.
--
-- The declaration is a field, not prose: the row must carry recitationSourceId, or an explicit
-- hasRecitation of true or false, or a recitationChapters array. A row carrying the word
-- "recitation" in its description is not a row that says what it plays, and the check reads keys
-- with exact values rather than searching text.

begin;

create or replace function public.video_generation_request_requires_recitation_declaration()
returns trigger
language plpgsql
as $$
declare
  cites_verse boolean;
  declares_recitation boolean;
  cited text;
begin
  -- A verse citation, from either spelling the writers use.
  cited := coalesce(new.content ->> 'sourceId', new.content ->> 'source_id', '');
  cites_verse :=
    cited ~ '^quran:[0-9]{1,3}:[0-9]{1,3}$'
    or (
      coalesce(new.content ->> 'surahId', '') ~ '^[0-9]{1,3}$'
      and coalesce(new.content ->> 'ayahNumber', '') ~ '^[0-9]{1,3}$'
    );

  if not cites_verse then
    return new;
  end if;

  declares_recitation :=
    coalesce(length(btrim(new.content ->> 'recitationSourceId')), 0) > 0
    or lower(coalesce(new.content ->> 'hasRecitation', '')) in ('true', 'false')
    or jsonb_typeof(new.content -> 'recitationChapters') = 'array';

  if declares_recitation then
    return new;
  end if;

  raise exception using
    errcode = '23514',
    message = format(
      'لم يُقبل طلب «%s»: يشير إلى آية ولا يحدد تلاوتها. أضف recitationSourceId لمصدر معتمد من السجل، أو hasRecitation=false إن كان الفيلم بلا تلاوة.',
      coalesce(new.title, '(بلا عنوان)')
    ),
    hint = 'The row cites a verse and declares nothing about its recitation. Name the approved source id, or say hasRecitation=false.';

  return new;
end;
$$;

drop trigger if exists video_generation_request_requires_recitation_declaration on public.video_generation_requests;

create trigger video_generation_request_requires_recitation_declaration
  before insert on public.video_generation_requests
  for each row
  execute function public.video_generation_request_requires_recitation_declaration();

comment on function public.video_generation_request_requires_recitation_declaration() is
  'Refuses a request row that cites a verse and declares no recitation: no recitationSourceId, no explicit hasRecitation, no recitationChapters. Scope is verse-citing rows only; see the migration header for what it does not cover.';

commit;
