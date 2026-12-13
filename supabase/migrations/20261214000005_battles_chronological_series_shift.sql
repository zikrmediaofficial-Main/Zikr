-- Move the chronological series up one so nakhlah (105) sits where it happened.
--
-- The series read 101 waddan, 102 buwat, 103 ushayra, 104 safwan, 105 qarqarat
-- al-kudr ... 116 taif. Nakhlah is Rajab of year 2, before Badr; safwan is
-- Jumada II and qarqarat al-kudr is after the return from Badr. So Nakhlah
-- belongs between safwan and qarqarat al-kudr: every row from qarqarat al-kudr
-- onward moves up one (105 -> 106 ... 116 -> 117) and nakhlah takes 105.
--
-- The shift goes through negative values first so no intermediate state can
-- collide with a row that has not moved yet, whether or not order_num carries a
-- unique index.
--
-- Slugs are the stable key; nothing links by order_num, so this changes display
-- order only.

begin;

update battles
set order_num = -order_num
where order_num between 105 and 116
  and slug <> 'nakhlah';

update battles
set order_num = -order_num + 1
where order_num between -116 and -105;

update battles
set order_num = 105
where slug = 'nakhlah';

commit;

-- Verified sequence after applying (17 rows, no gap, no duplicate):
--   101 waddan, 102 buwat, 103 ushayra, 104 safwan, 105 nakhlah,
--   106 qarqarat al-kudr, 107 banu qaynuqa, 108 sawiq, 109 banu al-nadir,
--   110 dumat al-jandal, 111 banu qurayza, 112 muraysi, 113 dhat al-riqa,
--   114 mu'tah, 115 dhat al-salasil, 116 tabuk, 117 taif.
