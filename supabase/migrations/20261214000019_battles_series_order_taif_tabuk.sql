-- Series order fix: taif is year 8 and tabuk is year 9, but the rows carried
-- tabuk 116 and taif 117, so a reader walking the series met year 9 before
-- year 8. The two rows are adjacent, so the fix is a swap and nothing else.
--
-- Checked before writing: nothing keys off battles.order_num except display and
-- ordering (src/app/(ar)/battles/page.tsx prints it and the service orders by
-- it); no foreign key, link or event row references the number, and
-- battle_events.order_num is the station index inside its own battle, untouched
-- here. The negative step is the same trick 20261214000005 used, so a unique
-- constraint on order_num cannot collide mid-swap.

begin;

update battles set order_num = -order_num where slug in ('taif', 'tabuk');
update battles
set order_num = case slug when 'taif' then 116 when 'tabuk' then 117 end
where slug in ('taif', 'tabuk');

commit;
