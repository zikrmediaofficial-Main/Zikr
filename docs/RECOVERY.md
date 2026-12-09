# استرجاع المشروع من نسخة احتياطية

اكتبت الصفحة دي عشان أي حد — من غير أي معرفة بالمحادثة اللي اتبنى فيها المشروع — يقدر يرجّع ذِكرٌ كامل على حساب جديد.

## ١. هات النسخة

ثلاث أماكن، بأولوية الترتيب:

1. **الميرور الخاص:** `zikrofficial-X/Zikr-mirror` (خاص). استنسخه:
   ```bash
   git clone https://github.com/zikrofficial-X/Zikr-mirror.git zikr
   ```
2. **البكت:** مشروع Supabase `zqtssvlvmkzeeyqghqfk`، بكت `zikr-backups` (خاص). كل نسخة تحت مجلد بتاريخها `YYYYMMDDTHHMMSSZ/`، وجواها:
   - `repo.bundle` — كل الفروع والتاريخ: `git clone repo.bundle zikr`
   - `content.tar.gz` · `public-mushaf.tar.gz` · `public-offline-content.tar.gz` · `supabase-migrations.tar.gz`
   - `db/` — بيانات القاعدة (بدون أي بيانات أشخاص) + `schema.json`
   - `env-names.txt` — أسماء متغيرات البيئة المطلوبة (مفيش قيم)
   - `manifest.json` — المرحلة والكوميت والفروع وبصمة sha256 لكل ملف
3. **الريبو الأصلي:** `zikrmediaofficiall/Zikr`.

## ٢. تحقق من سلامة النسخة

```bash
# البصمة لازم تطابق اللي في manifest.json
sha256sum <file>
```

## ٣. جهّز المشروع

```bash
git clone <bundle-or-mirror> zikr && cd zikr
corepack enable && pnpm install --frozen-lockfile
cp .env.example .env    # واملا القيم من جديد (مفيش قيم في أي نسخة)
pnpm exec tsc --noEmit
pnpm test
```

## ٤. جهّز قاعدة البيانات

```bash
# ١) مشروع Supabase جديد، وبعدها:
supabase link --project-ref <new-ref>
supabase db push          # يطبق كل الملفات في supabase/migrations
```

بيانات المحتوى موجودة في `db/` كملفات JSON لكل جدول. لتحميلها استخدم Management API أو `psql`:

```bash
psql "$DATABASE_URL" -c "\copy public.quran_surahs from 'db/quran_surahs.csv' csv header"
```

## ٥. المتغيرات المطلوبة

الأسماء في `env-names.txt`. القيم تتولد من جديد: مفاتيح Supabase من لوحة المشروع، ومفاتيح المزودين (Gemini، Cloudinary، mp3quran مش محتاج مفتاح) من حساباتهم. **مفيش أي قيمة سرية في أي نسخة احتياطية، وده مقصود.**

## ٦. شغّل وتأكد

```bash
pnpm build && pnpm start
node scripts/backup/secret-scan.mjs
```

## ٧. ابني نسخة احتياطية جديدة

```bash
bash scripts/backup/snapshot.sh "<phase label>" /tmp/backups
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup/upload.mjs <snapshot dir>
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup/retention.mjs 2
GITHUB_TOKEN=... node scripts/backup/verify-private.mjs zikrofficial-X/Zikr-mirror zikrmediaofficiall/Zikr
```

## ٨. استرجاع نسخة من البكت

سوبابيز بترفض أي أوبجكت أكبر من 50 ميجا، فـ `repo.bundle` (تاريخ الريبو كامل، ~120 ميجا) بيتخزن **مقسّم**: `repo.bundle.part-000` و`part-001` وهكذا.

```bash
# نزّل كل الأجزاء بنفس الاسم، وبعدين:
cat repo.bundle.part-* > repo.bundle
shasum -a 256 repo.bundle   # لازم يطابق sha256 اللي في upload-report.json
git clone repo.bundle Zikr && cd Zikr && git branch -a
```

- `upload-report.json` (وبيظهر في مخرجات الرفع) فيه لكل ملف: الحجم والـ sha256 و`read_back_ok`، وللملفات المقسمة قائمة `chunks`.
- الرفع idempotent: إعادة تشغيله على نفس البريفيكس بتتحقق من الموجود (409 Duplicate مش خطأ) بدل ما تفشل.
- **المانيفست جوه السنابشوت فيه sha256 لكل جزء أصلي**، فلو الأجزاء اتجمعت والهاش طلع غلط، النسخة ترمى وتتعمل من جديد.

## قواعد ثابتة

- الميرور والريبو لازم يفضلوا **خاص** — `verify-private.mjs` بيفشل لو واحد بقى عام.
- أي دفع بيتسبقه `secret-scan.mjs`؛ لو لقى توكن أو كلمة سر، الدفع بيقف.
- نسخة بعد كل مرحلة، ومرة كل يوم لو المرحلة طولت.
- البكت بيحتفظ بآخر نسختين + نسخة عند نهاية كل موجة.
