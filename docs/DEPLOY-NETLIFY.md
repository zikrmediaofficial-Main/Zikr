# نشر بديل على Netlify

الطريق الأساسي هو كلاودفلير (OpenNext على Worker + assets). الملف ده موجود عشان لو كلاودفلير اتعطّل أو الحساب اتقفل، النقل يتم في دقايق مش من الصفر.

## ليه ده شغّال مع تطبيقنا

التطبيق فيه API routes وصفحات auth وقراءة من Supabase في السيرفر، فمش static export. Netlify بيشغّل **Next.js Runtime** بنفسه (`@netlify/plugin-nextjs`) وبيدعم App Router و route handlers و ISR، فالسلوك قريب من Vercel الأصلي.

## الملفات اللي في الريبو

- `netlify.toml` — أمر البيلد `pnpm build`، مجلد النشر `.next`، بلجن `@netlify/plugin-nextjs`، و`NODE_OPTIONS=--max-old-space-size=7168` (البيلد محتاج ذاكرة؛ ٢ جيجا مش كفاية).
- `.github/workflows/deploy-netlify.yml` — يبني وينشر بـ`netlify-cli` لما الـsecrets تتسجل. من غيرهم بيعمل بيلد بس ويكمل بنجاح.

## الخطوات من حساب جديد (يدوياً، ١٠ دقايق)

1. اعمل حساب على netlify.com (خطة Free تكفي: ١٠٠ جيجا باندويث و٣٠٠ دقيقة بيلد شهرياً).
2. **Add new site → Import an existing project → GitHub**، واختار `zikrmediaofficiall/Zikr` والفرع `feat/mushaf-604` (أو `main` بعد الدمج).
3. Netlify هيقرأ `netlify.toml` لوحده. سيب أمر البيلد زي ما هو.
4. **Site configuration → Environment variables**، ضيف:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://zqtssvlvmkzeeyqghqfk.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = المفتاح العام (نفس اللي في GitHub variables)
   - أي متغيرات سرية بيحتاجها التطبيق (خدمة البريد، مفاتيح الأدمن) — دي لازم تتنقل من Vercel يدوياً، **متحطهاش في الريبو**.
5. **Deploy site**. أول بيلد بياخد ٥–١٠ دقايق على بنيتهم.
6. **Domain management → Add a domain**، وضيف الدومين. لو الدومين على كلاودفلير DNS: ضيف CNAME للـ`<site>.netlify.app` أو خلي Netlify يدير الـDNS.
7. **للتشغيل من GitHub Actions بدل البيلد اليدوي:** من Netlify خد **Personal access token** (User settings → Applications) و**Site ID** (Site configuration → General → Site ID)، وسجلهم في الريبو كـ`NETLIFY_AUTH_TOKEN` و`NETLIFY_SITE_ID`. بعدها `deploy-netlify` workflow بينشر لوحده.

## الفرق العملي عن كلاودفلير

| | كلاودفلير (OpenNext) | Netlify |
|---|---|---|
| نوع التشغيل | Worker + static assets | Next.js Runtime على Node |
| توافق Next.js | جيد، وبعض الميزات ليها حدود | أعلى توافق، أقرب لـVercel |
| البيلد | عندنا على runner | عندهم (أو عندنا عبر CLI) |
| التكلفة | Free tier سخي | Free tier محدود بس كافي للبداية |
| النشر الأول | `wrangler deploy` بعد التوكن | ربط الريبو + متغيرات |

## التحقق بعد النشر

مش بنعتبر النشر ناجح من مخرجات الأداة. لازم:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<site>.netlify.app/
curl -s -o /dev/null -w "%{http_code}\n" https://<site>.netlify.app/videos
curl -s -o /dev/null -w "%{http_code}\n" https://<site>.netlify.app/lessons/tajweed/izhar
```

- التلاتة لازم يرجّعوا **200**، والصفحة لازم تظهر فيها عناصر حقيقية (عناوين الدروس، فيديوهات، آيات) مش شاشة بيضا.
- لو ظهرت 500: السبب الأشهر متغير بيئة ناقص (`NEXT_PUBLIC_SUPABASE_*`).
