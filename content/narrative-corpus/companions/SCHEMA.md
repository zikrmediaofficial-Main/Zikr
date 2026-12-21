# شكل مدخل الصحابي

الصحابي ليس مرحلةً كالسيرة ولا سلسلة غزوات كالغزوات: حياته محطات، وبعضها لا يُروى إلا من كتاب تراجم، وبعضها في الصحيحين. لذلك يُقسم المدخل محطات، لكل محطة عنوان ونص مسند، ثم تُلحق بها قوائم الخلاف والأخبار الضعيفة وما لم يُسجَّل ومصادر المدخل — كما في الغزوات.

الفرق عن الغزوات أن المقطع هنا **ترجمة في كتاب**، لا فصل في السيرة: يُسمّى العمل والطبعة والصفحات، ثم يُكتب على تلك الصفحات وحدها.

## الملف: `companions/<slug>.json`

```json
{
  "kind": "companion",
  "slug": "abu-huraira",
  "name": "أبو هريرة رضي الله عنه",
  "span": [ { "work": "…", "author": "…", "edition": "…", "from": "ج٧ ص٣٤٩", "to": "ج٧ ص٣٥٩", "url": "…" } ],
  "covers": "سطر واحد: ما يغطيه المدخل وما لا يدخل فيه.",
  "stations": [ { "order": 1, "title": "…", "title_en": "…", "event_type": "…", "body": "…" } ],
  "sources": [ { "work": "…", "author": "…", "edition": "…", "locator": "…", "url": "…" } ],
  "contested": [ { "claim": "…", "positions": "…", "resolution": "…" } ],
  "weak_reports": [ { "report": "…", "grading": "…", "source": "…" } ],
  "not_recorded": [ "…" ],
  "reviewed_against_range": [ { "work": "…", "from": "…", "to": "…", "reviewed_at": "YYYY-MM-DD", "reviewer": "…" } ],
  "editorial_notes": "…"
}
```

- **`span`** هو المقطع الذي كُتب عليه النص. يُملأ أولًا، ويُقرأ قبل الكتابة. اختياره هو العمل التحريري.
- **`stations`** تُنشر صفوفًا في `companion_stories`: `title` → `title_ar`، `title_en` → `title_en` (إلزامي، لا يقبل الفراغ)، `body` → `content_ar`، `event_type` → `story_type`، `order` → `order_num`.
- **`event_type`** واحد من: `lineage`، `kunya`، `arrival`، `conversion`، `poverty`، `memory`، `knowledge`، `narration`، `governance`، `transmission`، `death`، `lessons`.
- **`covers` + `contested` + `weak_reports` + `not_recorded` + `sources` + `span` + `reviewed_against_range` + `editorial_notes`** تذهب إلى `companions.metadata.narrative`، والمصادر وحدها تُكرَّر في `metadata.references` لأن الصفحة تعرضها من هناك.
- **كل محطة تحمل إحالتها** في آخرها: `(الإصابة، ج٧ ص٣٥٤)` أو `(صحيح البخاري، حديث ٦٤٥٢)`. والاستثناء الوحيد محطة `lessons`، فهي تحرير لا خبر، ويُقال ذلك في آخرها.
- **أرقام الحديث** بترقيم سنّة.كوم، وهو ترقيم جدول `hadiths` في الموقع نفسه، فيُفتح الرقم للقارئ من الكتالوج نفسه لا من كتاب آخر.
- **`reviewed_against_range`** يُكتب بعد قراءة المسودة مرة ثانية على المقطع، بتاريخ واسم مراجع. لا يُكتب قبله.

## ما لا يُفعل

- لا يُملأ فراغ بجملة معقولة: يُكتب في `not_recorded` بأدب «لم يُذكر في الصفحات المقروءة».
- لا يُنقل خبر ضعيف في النثر: يُكتب في `weak_reports` بدرجته ومن ضعّفه.
- لا يُنسب إلى النبي ﷺ ما رواه الصحابي عن كعب أو غيره من أهل الكتاب؛ وهذا باب يُعقد له موضع مستقل كما في محطة «ما رواه عن كعب».
- لا تُكتب محطة بلا إحالة، ولو كانت قصيرة.
