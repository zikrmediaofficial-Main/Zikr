# ليل — بيان الحالات (ملف الفيلم)

كل الملفات 1024×1024 RGBA، وكل واحد معاه نسخة `-cream-640` على #FBF7EF بنسبة 0.625.
التسجيل: عرض الرأس 432–446، أعلى الرأس y=7–13، محور الوجه x=470±2.5.

## ١. التعبيرات — `layl-face-<state>-1024.png`

| الحالة | إمتى |
|---|---|
| `neutral` | الوش الافتراضي، من غير تعبير |
| `happy` | فرح حقيقي، الضحكة في الوش نفسه |
| `angry` | زعل وحدة، الحواجب تحت ومتقفلة |
| `sad` | حزن، وسط الحواجب مرفوع والشفايف تحت |
| `afraid` | خوف، عين مفتوحة والحواجب مرفوعة |
| `thoughtful` | سرحان، العين برّه والشفايف على جنب |
| `eyes-closed` | رمشة كاملة |
| `look-away` | العين على جنب، للحظة التردد قبل الرد |

## ٢. الرمشة — `layl-blink-<state>-1024.png`

`open` / `half` / `closed` — من نفس الجيل، ومتسجّلة على نفس الرأس.

## ٣. أشكال البق — `layl-mouth-<state>-1024.png`

`neutral` (المقفول الافتراضي) / `pressed` (m b p) / `small` / `mid` / `wide` / `round` (و، ضمة).

## ٤. أي بق يروح مع أي تعبير

| التعبير | أشكال البق المسموحة | ممنوعة |
|---|---|---|
| neutral | الستة كلهم | — |
| happy | neutral، small، mid، wide، round | pressed (شفايف مقفولة بضغط تناقض الضحكة) |
| angry | pressed، small، mid، wide | round (بتقرأ استغراب) |
| sad | neutral، pressed، small | wide، round |
| afraid | small، mid، round | pressed (بتقرأ زعل) |
| thoughtful | neutral، pressed، small | wide |
| eyes-closed | neutral، pressed، small | wide، round |
| look-away | neutral، pressed، small، mid | — |

القاعدة: الضحكة والزعل والخوف كلهم في طبقة الوش، مش في البق. مفيش سنان في أي حالة، ومفيش شكل بق بيحمل تعبير.
