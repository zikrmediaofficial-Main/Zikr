-- prophets: set the whole series to the book's own page order, in one statement.
--
-- The rule: each prophet takes the number of the page where Ibn Kathir begins
-- treating him, not where his story falls in history. The book follows the Quran's
-- order of mention, so Lut sits after Ishaq (his section opens inside Ibrahim's death
-- chapter, p.254) and Yunus after Ayyub and Dhul-Kifl.
--
-- Why all 25 rows and not just the written ones: the index already carries 25 rows
-- (verified against /api/content/prophets), and renumbering only the written entries
-- would collide with the seeded numbers of the unwritten ones (Musa 14, Harun 15,
-- Dhul-Kifl 16, Yunus 17). One statement, whole series, no intermediate collisions.
--
-- Justified pages (printed pagination; the site's page index = printed + 17):
--   adam p.1, idris p.71, nuh p.74, hud p.120, salih p.145, ibrahim p.167,
--   ismail p.200, ishaq p.218, yaqub p.221, lut p.254, shuayb p.272, yusuf p.306,
--   ayyub p.360, dhulkifl p.369, yunus p.386, then musa and what follows him in the
--   book's order (harun inside Musa, ilyas with al-Khidr, then dawud and sulayman,
--   then zakariya, yahya, isa). muhammad stays last; his corpus is the seerah.
--
-- Slugs and titles are not touched: the public URL is /prophets/<slug> and
-- order_num is display order only (src/features/prophets/services/prophets.ts).

begin;

update prophets p
set order_num = v.order_num
from (values
  ('adam', 1),
  ('idris', 2),
  ('nuh', 3),
  ('hud', 4),
  ('salih', 5),
  ('ibrahim', 6),
  ('ismail', 7),
  ('ishaq', 8),
  ('yaqub', 9),
  ('lut', 10),
  ('shuayb', 11),
  ('yusuf', 12),
  ('ayyub', 13),
  ('dhulkifl', 14),
  ('yunus', 15),
  ('musa', 16),
  ('harun', 17),
  ('ilyas', 18),
  ('alyasa', 19),
  ('dawud', 20),
  ('sulayman', 21),
  ('zakariya', 22),
  ('yahya', 23),
  ('isa', 24),
  ('muhammad', 25)
) as v(slug, order_num)
where p.slug = v.slug;

commit;
