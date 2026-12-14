-- uhud was the first battle entry and used event_type 'events', which is not in
-- EVENT_LABELS on the battle page, so those stations rendered with no label at
-- all. Map them to 'battle' (same displayed label as 'story': الأحداث).

begin;

update battle_events
set event_type = 'battle'
where event_type = 'events'
  and battle_id = (select id from battles where slug = 'uhud');

commit;
