# المسابقات

كل مسابقة ملف JSON هنا. المسابقة لا تظهر على الموقع إلا بعد `publish`، ولا تظهر خارج نافذة `starts_at` / `ends_at`.

| الحقل | المعنى |
| --- | --- |
| `id` | معرّف ثابت |
| `slug` | اسم الملف والمعرّف في الرابط |
| `title` | عنوان المسابقة |
| `description` | وصف قصير يظهر في الكارت |
| `prize` | الجائزة كما تُكتب للزائر |
| `rules` | الشروط، نص أو Markdown |
| `imageUrl` | صورة الكارت (اختياري) |
| `starts_at` | بداية الظهور، ISO 8601. فارغ = يظهر بمجرد النشر |
| `ends_at` | نهاية الظهور، ISO 8601. فارغ = يظل ظاهرًا حتى إلغاء النشر |
| `published` | `false` = مسودة مخفية |

## الأوامر

```bash
node scripts/content/competition.mjs list
node scripts/content/competition.mjs new --title "مسابقة حفظ جزء تبارك" --starts 2026-12-10T09:00:00Z --ends 2026-12-24T21:00:00Z --prize "..."
node scripts/content/competition.mjs publish hafz-tabarak
node scripts/content/competition.mjs schedule hafz-tabarak --starts 2026-12-12T09:00:00Z --ends 2026-12-26T21:00:00Z
node scripts/content/competition.mjs unpublish hafz-tabarak
```

بعد أي تعديل: `pnpm exec tsx scripts/content/test-competitions.mjs` للتأكد من قواعد الظهور.
