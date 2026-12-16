/**
 * The adhkar editorial briefs, kept as a refusal reference and never as content.
 *
 * These six paragraphs described videos - "فيديو تجميعي يشرح…", "كل بطاقة في ذِكر يجب أن…" - and
 * they were written to be read by us, not by a viewer. On 2026-12-16T00:13:04Z the card on
 * W5JzlXoFCns carried one of them, cut mid-sentence, because a pool that reads the database
 * first drew a row that held this text.
 *
 * They are no longer in the curated adhkar content: each of those entries now carries the
 * dhikr itself, with its reference. The paragraphs stay here so `assertNotEditorialAdhkarSource`
 * can still refuse them by identity if they ever appear again - in a database row, in an old
 * request, or in a paste. Do not render from this file. Do not delete it to tidy up: deleting it
 * is how the guard loses the memory of the words that shipped.
 */
export const ADHKAR_EDITORIAL_BRIEFS: readonly { id: string; text: string }[] = [
  { id: "brief/curated-adhkar-post-prayer", text: "يمكن تحويل ذكر ما بعد الصلاة إلى مقطع صوتي تعليمي يذكّر المستخدم بالتسبيح والتحميد والتكبير بعد الفريضة. المرجع يذكر صيغاً وعدداً محدداً، لذلك لا ينبغي دمج صيغ مختلفة في بطاقة واحدة دون بيان الرواية." },
  { id: "brief/curated-adhkar-two-light-words", text: "سبحان الله وبحمده، سبحان الله العظيم: ذكر قصير يصلح لمقطع لا يتجاوز دقيقة، مع شرح أن الحديث وصف الكلمتين بفضائل عظيمة. الأفضل إبقاء الفيديو على النص الثابت وعدم إضافة أرقام أو نتائج لم ترد في المصدر." },
  { id: "brief/curated-adhkar-morning-evening", text: "فيديو تجميعي يشرح فكرة ورد الصباح والمساء ويقسمه إلى وحدات: التوحيد، الاستعاذة، التسبيح، والاستغفار. كل ذكر يجب أن يحتفظ بمرجعه وعدده الخاص به، ولا يصح دمج الفضائل بين أحاديث مختلفة." },
  { id: "brief/curated-adhkar-dhikr-after-salah", text: "تذكير صوتي هادئ بعد الصلاة يوجه المستخدم إلى المحافظة على الأذكار الثابتة بعد الفريضة. يفضل في الفيديو إظهار المرجع والعدد، مع إتاحة خيار الإيقاف أو التكرار دون ادعاء أن التسجيل نفسه عبادة مستقلة." },
  { id: "brief/curated-adhkar-dhikr-without-exaggeration", text: "مقطع توعوي يشرح للمستخدم أن الذكر الثابت شيء، والعبارات المنتشرة المنسوبة إلى السنة شيء آخر. كل بطاقة في ذِكر يجب أن تذكر المصدر أو تصف نفسها صراحة بأنها دعاء عام غير منسوب." },
  { id: "brief/curated-adhkar-counts", text: "العدد في واجهة الأذكار ليس رقماً تجميلياً؛ إذا ورد في الرواية عدد محدد يظهر كما هو، وإذا لم يثبت عدد فلا نخترع عدداً. هذه القاعدة تمنع الخلط بين السنة والتصميم التعليمي." },
];
