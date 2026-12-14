# Where each ZIKR section is linked from (2026-12-02)

The site catalog in `src/lib/navigation/catalog.ts` is the single source for the
home page sections grid, the `/sections` guide, the mobile More drawer, the admin
sections list and the nav visibility controls. A page that is not in the catalog
is reachable only by typing its URL.

## Added in this change

| Page | Catalog group | Home page | Mobile More | `/sections` | Footer | Sitemap |
| --- | --- | --- | --- | --- | --- | --- |
| `/occasions` | المواسم والمناسبات (new group `seasons`) | seasons band card + sections grid | group `seasons` | `#seasons` | section links | yes |
| `/ramadan` | المواسم والمناسبات (new group `seasons`) | seasons band card + sections grid | group `seasons` | `#seasons` | section links | yes |
| `/knowledge` | المعرفة والمحتوى | sections grid | knowledge group | `#knowledge` | via catalog | already present |

`/sections` itself is now the first row of the mobile More drawer, so the full
index is one tap away on a phone as well as in the desktop navigation.

`/duas` and `/youtube` stay out of the catalog on purpose: they are redirects to
`/dua` and `/videos`, not sections of their own.

## Where the season band sits

The home page renders the band directly under the prayer times block, before the
featured videos: a card for رمضان and a card for المناسبات والأعياد, each linking
to its page, with a link to `/sections#seasons`.
