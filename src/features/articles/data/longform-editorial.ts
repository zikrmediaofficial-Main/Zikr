import type { StaticArticle } from "@/features/articles/data/articles";
import { longformExtraBatch1 } from "@/features/articles/data/longform-extra-1";
import { longformExtraBatch2 } from "@/features/articles/data/longform-extra-2";

const publishedAt = "2026-10-15T00:00:00.000Z";

type LongformSeed = Omit<StaticArticle, "title" | "summary" | "content" | "featured_image_url" | "views" | "created_at">;

function longformArticle(seed: LongformSeed): StaticArticle {
  return {
    ...seed,
    title: seed.title_ar,
    summary: seed.summary_ar,
    content: seed.content_ar,
    featured_image_url: null,
    views: 0,
    created_at: publishedAt,
    featured: true,
    metadata: { ...seed.metadata, editorial: true, reviewedAt: publishedAt },
  };
}

const baseLongformEditorialArticles: StaticArticle[] = [
  longformArticle({
    id: "longform-pillars-of-islam",
    title_ar: "أركان الإسلام الخمسة: شرح مبسط وأثرها في الحياة اليومية",
    title_en: "The Five Pillars of Islam: A Clear Guide and Their Daily Impact",
    slug: "five-pillars-of-islam-practical-guide",
    summary_ar: "شرح هادئ للأركان الخمسة: الشهادتان والصلاة والزكاة والصيام والحج، مع بيان معنى كل ركن وأثره العملي وأخطاء شائعة في فهمه.",
    summary_en: "A calm explanation of the five pillars with their meaning, practical impact, and common misunderstandings.",
    author: "فريق التحرير في ذِكر",
    tags: ["أركان الإسلام", "الصلاة", "الزكاة", "الصيام", "الحج"],
    category_id: "aqeedah",
    metadata: {
      references: [
        { url: "https://sunnah.com/bukhari:8", title_ar: "صحيح البخاري، حديث 8: بُني الإسلام على خمس", source_type: "السنة النبوية" },
        { url: "https://quran.com/2/43", title_ar: "القرآن الكريم: البقرة 43 — إقامة الصلاة وإيتاء الزكاة", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/183", title_ar: "القرآن الكريم: البقرة 183 — فرض الصيام", source_type: "القرآن الكريم" },
        { url: "https://quran.com/3/97", title_ar: "القرآن الكريم: آل عمران 97 — الحج إلى البيت", source_type: "القرآن الكريم" },
      ],
    },
    content_en: `Al-Bukhari and Muslim report, on the authority of Abdullah ibn Umar, may God be pleased with him, that the Prophet ﷺ said: "Islam is based on five: the testimony that there is no god but God and that Muhammad is the Messenger of God, the establishing of prayer, the giving of zakat, the pilgrimage to the House, and the fast of Ramadan."

The image of a building carries a meaning worth pausing on. These five are not the whole of the religion, but they are the foundation everything above them stands on. Whoever takes care of the foundation finds it easy to build on top of it: character, dealings with people, knowledge, good work. Whoever neglects it is left with whatever stands above, unsteady, however fine it looks from the outside.

### The first pillar: the two testimonies

To bear witness that there is no god but God and that Muhammad is the Messenger of God. The first half means setting God alone apart in worship, in reverence and in supplication. The second means believing that Muhammad ﷺ is God's Messenger and that the sound way of worship is the one he brought. The testimony is not a sentence said once and forgotten. It is a declaration of the direction of a whole life: what I worship, whom I follow, and by what measure I judge things. Its effect therefore shows in small details, in truthfulness of speech, in honesty at work and in humility in dealing with people, because someone who knows that God sees him has no need of another watcher.

### The second pillar: prayer

God commanded it in many places in the Quran, among them His saying in Surat al-Baqarah:

> And establish prayer and give zakāh and bow with those who bow [in worship and obedience].
> — Quran 2:43, Sahih International

A Muslim prays five times in a day and a night: Fajr, Dhuhr, Asr, Maghrib and Isha. They divide the day into stations at which a person returns to his Lord and reviews himself. One practical benefit is that prayer teaches order: the time is fixed, purity beforehand is required, and the row and the congregation teach equality. The most common mistake people make is to postpone the prayer on the excuse of being busy until its time has gone. The better course is to make the prayer the fixed point in the schedule and arrange the work around it, not the other way round.

### The third pillar: zakat

It is a set right in wealth, paid to those entitled to it once the wealth reaches the threshold and a full year has passed over it, with its conditions. It is not a favour from the rich. It is worship, and it is the right of the poor and the needy in the wealth of the wealthy, and it purifies the wealth and the self of stinginess. Zakat benefits the whole of society because it narrows the gap between people and protects the dignity of the one in need. It differs from voluntary charity in that the first is an obligation with a fixed amount and conditions, while the second is open according to what a person can afford. The details of the calculation and the threshold should be asked of a reliable body or people of knowledge, because they change with the kind of wealth and its price.

### The fourth pillar: the fast of Ramadan

God says in Surat al-Baqarah:

> O you who have believed, decreed upon you is fasting as it was decreed upon those before you that you may become righteous.
> — Quran 2:183, Sahih International

The highest purpose of the fast is not hunger in itself but the building of God-consciousness: a person trains himself to restrain his desires, his speech and his habits. The one fasting abstains from food, drink and what breaks the fast from the first light of dawn until the sun sets, and keeps his tongue, his hearing and his sight from what God has forbidden. Many people find the month of fasting a chance to put their habits back in order: sleep, food, reading, and their relationship with their family. Among the common mistakes of fasting is turning it into a month of late nights and excess in food after sunset, so that its purpose as training is lost.

### The fifth pillar: the pilgrimage to the House

God says in Surat Al Imran:

> And [due] to Allāh from the people is a pilgrimage to the House - for whoever is able to find thereto a way.
> — Quran 3:97, Sahih International

The pilgrimage is the obligation of a lifetime on whoever is able to make the journey in body and in wealth. It includes defined acts in Mecca and at the sacred sites, among them entering the state of consecration, the circling of the House, the walking between Safa and Marwa, and standing at Arafah. In it there is a clear picture of equality, as Muslims from every country gather in one garment, in one place, towards one purpose. The pilgrimage is not a tourist journey, and so whoever intends it needs to learn its rites before travelling and to prepare himself in body, in wealth and in mind.

### The pillars are one structure, not a list of options

The five are interlocking, not a menu. Each one addresses a side of the person. The two testimonies put belief right. Prayer puts a person's relationship with his Lord right every day. Zakat puts his relationship with his wealth and his community right. Fasting disciplines the self and its appetites. The pilgrimage brings together detachment, sacrifice and unity. It therefore does not hold that a great many voluntary acts make up for leaving the obligatory ones, nor that performing the obligatory ones as a form is enough without character. Worship that does not change behaviour needs reviewing, not abandoning.

### Three questions to ask yourself from time to time

Do I perform the obligatory acts at their time and in the right way? Do I know the meaning of what I say and do in worship, or do I perform it without attention? And has the effect of worship shown in how I deal with my family, my colleagues and my neighbours? If the answer to the third is weak, that is a sign that the worship still needs a greater presence of heart.

### For the beginner

Do not try to put everything right in one week. Begin by making the prayers steady at their times, then learn the meaning of what you recite in them, then set the matter of your zakat and your fasting out in a clear plan, and take for yourself a teacher or a reliable book to ask when you need to. The religion is taken gradually and with understanding, and the Prophet ﷺ said that the deeds most beloved to God are the most constant, even if few. Steadiness on a little that is correct is better than a great surge that stops after a few days.

### References

- Sahih al-Bukhari 8, the five pillars, on the authority of Ibn Umar: sunnah.com/bukhari:8
- Quran 2:43, 2:183 and 3:97, Sahih International, through the Quran.com API.
- Sahih al-Bukhari 6464, the most constant of deeds: sunnah.com/bukhari:6464

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API; the hadith text is from the Sunnah.com English translation of Sahih al-Bukhari. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar; detailed questions on zakat thresholds, travel and illness in fasting, and the rites of the pilgrimage should be taken to people of knowledge in your country.`,
    content_ar: `روى البخاري ومسلم عن عبد الله بن عمر رضي الله عنهما أن النبي ﷺ قال إن الإسلام بُني على خمس: الشهادتان، وإقام الصلاة، وإيتاء الزكاة، وحج البيت، وصوم رمضان. وتشبيه الإسلام بالبناء يكشف معنى مهماً: هذه الخمس ليست كل الدين، لكنها الأساس الذي يقوم عليه كل ما فوقه. فمن أحسن العناية بالأساس سهل عليه أن يبني فوقه الأخلاق والمعاملات والعلم والعمل الصالح، ومن ضيّعه بقي ما فوقه بلا ثبات مهما بدا جميلاً من الخارج.

الركن الأول: الشهادتان. أن يشهد الإنسان أن لا إله إلا الله وأن محمداً رسول الله. الجزء الأول يعني إفراد الله وحده بالعبادة والتعظيم والدعاء، والجزء الثاني يعني الإيمان بأن محمداً ﷺ رسول الله وأن طريق العبادة الصحيح هو ما جاء به. والشهادة ليست كلمة تُقال مرة واحدة ثم تُنسى، بل هي إعلان توجه كامل للحياة: ماذا أعبد، ومن أتبع، وبأي ميزان أحكم على الأمور؟ ولهذا فإن أثرها يظهر في تفاصيل صغيرة، كالصدق في الكلام والأمانة في العمل والتواضع في التعامل، لأن من علم أن الله يراه لم يحتج إلى رقيب آخر.

الركن الثاني: الصلاة. أمر الله بها في مواضع كثيرة من القرآن، ومنها قوله تعالى في سورة البقرة: وأقيموا الصلاة وآتوا الزكاة. والمسلم يصلي خمس صلوات في اليوم والليلة: الفجر والظهر والعصر والمغرب والعشاء، وهي تقسم يومه إلى محطات يعود فيها إلى ربه ويراجع نفسه. ومن فوائدها العملية أنها تعلّم النظام، فالموعد محدد، والطهارة قبلها واجبة، والصف والجماعة يعلّمان المساواة. وأكثر ما يقع فيه الناس من خطأ أن يؤجلوا الصلاة بحجة الانشغال حتى يخرج وقتها، والأولى أن تُجعل الصلاة هي الثابت في الجدول وتُرتب الأعمال حولها، لا العكس.

الركن الثالث: الزكاة. هي حق مالي مقدر يُدفع لمستحقيه إذا بلغ المال النصاب وحال عليه الحول بشروطه. وهي ليست تفضلاً من الغني، بل عبادة وحق للفقراء والمحتاجين في أموال الأغنياء، وتطهّر المال والنفس من الشح. وتفيد الزكاة المجتمع كله لأنها تقلل الفجوة بين الناس وتحفظ كرامة المحتاج. وتختلف الزكاة عن الصدقة التطوعية في أن الأولى فريضة لها مقدار وشروط، والثانية مفتوحة بحسب الاستطاعة. أما تفاصيل الحساب والنصاب فينبغي أن تُسأل عنها جهة موثوقة أو أهل علم، لأنها تتغير بحسب نوع المال وسعره.

الركن الرابع: صوم رمضان. قال الله تعالى في سورة البقرة إن الصيام كُتب على المؤمنين لعلهم يتقون. فالمقصود الأعلى من الصيام ليس الجوع في ذاته، بل بناء التقوى: أن يتدرب الإنسان على ضبط شهواته وكلامه وعاداته. والصائم يمتنع عن الأكل والشرب والمفطرات من طلوع الفجر إلى غروب الشمس، ويحفظ لسانه وسمعه وبصره عما حرم الله. ويجد كثير من الناس أن شهر الصيام فرصة لإعادة ترتيب العادات: النوم، والطعام، والقراءة، وعلاقتهم بالأهل. ومن أخطاء الصيام الشائعة تحويله إلى شهر سهر وإسراف في الطعام بعد المغرب، فيضيع معناه التربوي.

الركن الخامس: حج البيت. قال الله تعالى في سورة آل عمران إن لله على الناس حج البيت من استطاع إليه سبيلاً. فالحج فريضة العمر على من استطاع بدنياً ومالياً، ويتضمن أعمالاً محددة في مكة والمشاعر، منها الإحرام والطواف والسعي والوقوف بعرفة. وفيه صورة بليغة للمساواة، إذ يجتمع المسلمون من كل بلد بلباس واحد في مكان واحد وعلى هدف واحد. وليس الحج رحلة سياحية، ولذلك يحتاج من ينوي الحج إلى تعلم المناسك قبل السفر والاستعداد النفسي والمالي والصحي له.

هناك ملاحظة مهمة في فهم الأركان: الأركان الخمسة متكاملة وليست قائمة اختيارات. وكل ركن يعالج جانباً من الإنسان. الشهادتان تصحح الاعتقاد، والصلاة تصلح علاقته بربه كل يوم، والزكاة تصلح علاقته بماله ومجتمعه، والصيام يهذب نفسه ورغباته، والحج يجمع بين التجرد والتضحية والوحدة. ولذلك لا يصح أن يظن أحد أن كثرة النوافل تعوض ترك الفرائض، ولا أن أداء الفرائض شكلياً يغني عن الأخلاق.

وهناك ثلاثة أسئلة عملية يمكن أن يطرحها المسلم على نفسه كل فترة: هل أؤدي الفرائض في وقتها وعلى الوجه الصحيح؟ هل أعرف معنى ما أقوله وأفعله في العبادة أم أؤديه بلا انتباه؟ وهل ظهر أثر العبادة في معاملتي لأهلي وزملائي وجيراني؟ فإذا كان الجواب عن الثالث ضعيفاً فهذه إشارة إلى أن العبادة ما زالت تحتاج إلى حضور قلب أكبر. فالعبادة التي لا تغيّر السلوك تحتاج مراجعة، لا هجراً.

وللمبتدئ نصيحة بسيطة: لا تحاول إصلاح كل شيء في أسبوع واحد. ابدأ بتثبيت الصلوات في وقتها، ثم تعلّم معنى ما تقرأه فيها، ثم رتب أمر زكاتك وصيامك بخطة واضحة، واجعل لك معلماً أو كتاباً موثوقاً تسأله عندما تحتاج. فالدين يُؤخذ بالتدرج والفهم، وقد قال النبي ﷺ إن أحب الأعمال إلى الله أدومها وإن قلّ. والثبات على القليل الصحيح أفضل من اندفاع كبير ينقطع بعد أيام.

وأخيراً، تبقى المسائل التفصيلية في كل ركن، مثل شروط الزكاة ومقادير النصاب وأحكام السفر والمرض في الصيام ومناسك الحج، مما يختلف فيه تطبيق الأحوال الشخصية، ويحتاج إلى سؤال أهل العلم المعتمدين في بلدك. وهذا المقال تعريف عام للأركان وليس فتوى في حالة فردية.`,
  }),
  longformArticle({
    id: "longform-pillars-of-iman",
    title_ar: "أركان الإيمان الستة: ماذا نؤمن به وكيف يغيّر سلوكنا؟",
    title_en: "The Six Pillars of Faith: What We Believe and How It Shapes Conduct",
    slug: "six-pillars-of-iman-meaning-and-impact",
    summary_ar: "شرح مبسط لأركان الإيمان الستة من حديث جبريل: الإيمان بالله والملائكة والكتب والرسل واليوم الآخر والقدر، مع أثر كل ركن في السلوك.",
    summary_en: "A clear explanation of the six articles of faith from the hadith of Jibril and their effect on behavior.",
    author: "فريق التحرير في ذِكر",
    tags: ["الإيمان", "العقيدة", "الملائكة", "اليوم الآخر", "القدر"],
    category_id: "aqeedah",
    metadata: {
      references: [
        { url: "https://sunnah.com/muslim:8", title_ar: "صحيح مسلم، حديث 8: حديث جبريل في الإسلام والإيمان والإحسان", source_type: "السنة النبوية" },
        { url: "https://quran.com/2/285", title_ar: "القرآن الكريم: البقرة 285 — آمن الرسول بما أنزل إليه", source_type: "القرآن الكريم" },
        { url: "https://quran.com/4/136", title_ar: "القرآن الكريم: النساء 136 — أركان الإيمان", source_type: "القرآن الكريم" },
        { url: "https://quran.com/15/9", title_ar: "القرآن الكريم: الحجر 9 — حفظ الذكر", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `في حديث جبريل المشهور الذي رواه مسلم عن عمر بن الخطاب رضي الله عنه، سأل جبريل عليه السلام النبي ﷺ عن الإيمان فأجاب أن تؤمن بالله وملائكته وكتبه ورسله واليوم الآخر، وتؤمن بالقدر خيره وشره. هذه هي أركان الإيمان الستة، وهي الأساس العقدي الذي يبني عليه المسلم نظرته إلى نفسه والكون والحياة والموت. وإذا كانت أركان الإسلام أعمالاً ظاهرة، فأركان الإيمان تصديق وقناعة في القلب يظهر أثرها في العمل.

الركن الأول: الإيمان بالله. يعني الإيمان بوجوده سبحانه، وبأنه الرب الخالق المدبر، وبأنه وحده المستحق للعبادة، وبأن له الأسماء الحسنى والصفات العليا التي وصف بها نفسه. وأثر هذا الإيمان أن يعيش الإنسان مطمئناً لأن أمره بيد رحيم حكيم، وأن يستحيي من المعصية لأنه يعلم أن الله يراه، وأن يتوجه إليه بالدعاء دون وسيط. وهو أعمق ركن وأكثرها أثراً، وبقية الأركان تتفرع عنه وتخدمه.

الركن الثاني: الإيمان بالملائكة. الملائكة عالم غيبي خلقهم الله لعبادته وتنفيذ أمره، ولا يعصونه. روى مسلم أن النبي ﷺ أخبر أنهم خُلقوا من نور. ومنهم جبريل عليه السلام الموكّل بالوحي، وميكائيل الموكّل بالقطر، وإسرافيل الموكّل بالنفخ في الصور كما جاء في الأخبار، وملك الموت، والحفظة الذين يكتبون أعمال الإنسان. والإيمان بهم يعلّم المسلم أن عمله مسجل ومحفوظ، وأن حوله عالماً لا يراه، فيزداد مراقبة لنفسه وحياء. ولا نعبد الملائكة ولا ندعوهم، فهم عباد مكرمون.

الركن الثالث: الإيمان بالكتب. أنزل الله على رسله كتباً فيها الهداية، ومنها التوراة والإنجيل والزبور وصحف إبراهيم وموسى، وخاتمها القرآن الكريم. ونؤمن أن هذه الكتب في أصل نزولها من عند الله، وأن القرآن هو الكتاب الذي تعهد الله بحفظه، فقال في سورة الحجر إنه نزّل الذكر وإنه له لحافظ. ولذلك يرجع المسلم إلى القرآن مصدراً أعلى للتشريع والهداية، ويقرأه بتدبر ويطبقه في حياته، لا أن يجعله كتاباً للتبرك فقط.

الركن الرابع: الإيمان بالرسل. بعث الله رسلاً مبشرين ومنذرين، من أولهم نوح عليه السلام إلى خاتمهم محمد ﷺ، وسمّى القرآن بعضهم ومنهم إبراهيم وموسى وعيسى عليهم السلام. وهم بشر اصطفاهم الله بالوحي، ولا يُعبدون، ويجب احترامهم جميعاً دون تفريق بينهم في الإيمان بهم. ومن ثمرات هذا الركن أن يرى المسلم سلسلة واحدة من الرسالة والتوحيد، فلا يصاب بالتعصب، وأن يتخذ سيرة الأنبياء قدوة في الصبر والصدق والدعوة بالحكمة.

الركن الخامس: الإيمان باليوم الآخر. يشمل الإيمان بالموت وما بعده من البرزخ، ثم البعث والحشر والحساب والميزان، ثم الجنة والنار. هذا الركن يعطي للحياة معنى وللأعمال قيمة، لأن الإنسان لا يعيش عبثاً ولا يضيع حق مظلوم، فالعدل الكامل يتحقق في الآخرة. وأثره العملي أن يخفف تعلق القلب بالدنيا من غير ترك لها، وأن يدفع إلى الإحسان والبعد عن الظلم، لأن الحساب آتٍ. وكثير من الاضطراب الأخلاقي سببه ضعف الاستحضار لهذا الركن.

الركن السادس: الإيمان بالقدر. يعني أن يؤمن المسلم بأن الله علم الأشياء قبل وقوعها، وكتبها، وأنها لا تقع إلا بمشيئته وخلقه، وأن الإنسان مع ذلك له اختيار وإرادة وهو مسؤول عن أفعاله. وهذا الفهم لا يعني ترك الأسباب أو التواكل، فقد أمر الله بالعمل والسعي. وإنما يعني أن يعمل الإنسان ويأخذ بالأسباب، ثم يرضى بما يقع بعد ذلك، فلا يغتر عند النجاح ولا ينكسر عند الفشل. وأفضل ثمرة لهذا الركن راحة النفس من القلق على ما فات والخوف مما سيأتي.

ومن الأخطاء الشائعة في فهم الإيمان أن يختزله بعض الناس في كلمات تقال أو شعور عام بلا التزام. والمقصود أن الإيمان تصديق بالقلب، وإقرار باللسان، وعمل بالجوارح، يزيد بالطاعة وينقص بالمعصية عند أهل السنة. ومن الأخطاء كذلك الخوض في تفاصيل الغيب بلا دليل، كتحديد أسماء وأشكال وأحوال لم يرد بها نص صحيح. والأسلم الوقوف عند ما صح في القرآن والسنة، والسكوت عما لم يرد.

ويمكن أن يستفيد القارئ من هذه الأركان عملياً بخطوات بسيطة: اجعل لك وقتاً أسبوعياً لقراءة آيات تتحدث عن أحد الأركان وتأملها، واسأل نفسك كيف يغير هذا الركن تصرفاتك في العمل والبيت، وتعلّم أسماء الله الحسنى ومعانيها بالتدريج، واقرأ ما صح من أخبار اليوم الآخر في مصدر موثوق. وإذا أشكلت عليك مسألة عقدية فاسأل أهل العلم المعتبرين ولا تأخذها من حسابات مجهولة أو مقاطع مقتطعة.

وفي الخلاصة، أركان الإيمان ليست معلومات تُحفظ لاختبار، بل رؤية متكاملة للحياة: خالق يُعبد وحده، وعوالم غيبية نؤمن بها، وهداية أنزلها الله، ورسل قدوات، ويوم تُعرض فيه الأعمال، وقدر نطمئن إليه. ومن عاش بهذه الرؤية خفّ عليه ثقل الحياة وارتفع بأخلاقه ومعاملاته. والمسائل العقدية التفصيلية يُرجع فيها إلى كتب أهل العلم وشروحهم، وهذا المقال تعريف عام وليس بديلاً عن الدراسة المنظمة.`,
  }),
  longformArticle({
    id: "longform-zakat-guide",
    title_ar: "الزكاة: معناها وشروطها ومصارفها الثمانية بلغة مبسطة",
    title_en: "Zakat: Its Meaning, Conditions, and the Eight Categories of Recipients",
    slug: "zakat-meaning-conditions-and-recipients",
    summary_ar: "تعريف عام بالزكاة وحكمتها وشروط وجوبها ومصارفها الثمانية كما جاءت في سورة التوبة، مع تنبيهات عملية قبل حساب المقدار.",
    summary_en: "A general introduction to zakat, its wisdom, conditions, and the eight recipient categories from Surat At-Tawbah.",
    author: "فريق التحرير في ذِكر",
    tags: ["الزكاة", "الصدقة", "الفقه", "المال"],
    category_id: "fiqh",
    metadata: {
      references: [
        { url: "https://quran.com/9/60", title_ar: "القرآن الكريم: التوبة 60 — مصارف الزكاة", source_type: "القرآن الكريم" },
        { url: "https://quran.com/9/103", title_ar: "القرآن الكريم: التوبة 103 — خذ من أموالهم صدقة", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/110", title_ar: "القرآن الكريم: البقرة 110 — وأقيموا الصلاة وآتوا الزكاة", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `الزكاة في اللغة تدل على النماء والطهارة، وفي الشرع هي حق واجب في مال مخصوص يُدفع لأصناف مخصوصة بشروط معروفة. وهي الركن الثالث من أركان الإسلام، وقد قرنها الله بالصلاة في مواضع كثيرة من القرآن، ومنها قوله تعالى في سورة البقرة: وأقيموا الصلاة وآتوا الزكاة. هذا الاقتران يدل على أن العبادة في الإسلام لا تقتصر على علاقة الإنسان بربه، بل تشمل علاقته بالمجتمع الذي يعيش فيه.

الحكمة من الزكاة متعددة. فهي تطهّر نفس المسلم من الشح والبخل، وتطهّر ماله بإخراج حق الله فيه، كما في قوله تعالى في سورة التوبة: خذ من أموالهم صدقة تطهرهم وتزكيهم بها. وهي كذلك وسيلة للتكافل، فتسد حاجة الفقير وتقلل الفجوة بين طبقات المجتمع وتحمي المحتاج من ذل السؤال. وفي الجانب الاقتصادي تدفع الزكاة المال إلى التداول بدل أن يتكدس، فتنشط الأسواق وتحفظ حاجات الناس الأساسية.

على من تجب الزكاة؟ ذكر العلماء شروطاً عامة لوجوبها، أهمها: الإسلام، وملك المال ملكاً تاماً، وبلوغ المال النصاب، ومرور سنة هجرية كاملة عليه فيما يشترط له الحول. والنصاب هو الحد الأدنى من المال الذي إذا بلغه وجبت فيه الزكاة. وفي النقود والذهب والفضة وعروض التجارة يكون المقدار الواجب في المشهور هو ربع العشر، أي اثنان ونصف بالمئة من قيمة المال الذي بلغ النصاب وحال عليه الحول. أما الزروع والثمار والأنعام وغيرها فلها أحكام وأنصبة مختلفة. ويُحسب نصاب الذهب والفضة بمقادير معروفة عند أهل العلم ويقدّر بسعر اليوم، ولذلك يحسن الرجوع إلى جهة علمية موثوقة عند الحساب.

وقد بيّن الله مصارف الزكاة في آية واحدة من سورة التوبة، وهي ثمانية أصناف. الأول الفقراء، وهم من لا يجدون ما يكفيهم. الثاني المساكين، وهم من عندهم بعض الكفاية لكنها لا تسد حاجتهم. الثالث العاملون عليها، وهم الذين يجمعونها ويوزعونها في إطار منظم. الرابع المؤلفة قلوبهم، ومن معانيها من يُرجى تأليف قلبه أو تقوية إيمانه. الخامس في الرقاب، وأشهر صوره عتق العبيد وفك الأسرى. السادس الغارمون، وهم المدينون الذين عجزوا عن سداد ديونهم. السابع في سبيل الله، وهو ما يخدم الجهاد الشرعي، وقد توسع بعض العلماء المعاصرين في بعض صوره. الثامن ابن السبيل، وهو المسافر المنقطع الذي احتاج في سفره.

ولا تُعطى الزكاة لمن لا يجوز لهم أخذها عند أهل العلم، ومنهم الأصول والفروع الذين تلزم المزكي نفقتهم، وكذلك آل بيت النبي ﷺ عند جمهور العلماء. ومن الأخطاء الشائعة أن يدفع الإنسان زكاته لأقاربه المحتاجين بلا مراجعة للضوابط، أو أن يخلط بين الزكاة والصدقة التطوعية، فيعطي صدقة ظناً أنها تجزئ عن الزكاة الواجبة. وينبغي أن ينوي المزكي أن ما يخرجه هو الزكاة الواجبة وقت الإخراج.

وهناك نوع خاص هو زكاة الفطر، وهي تجب على المسلم عند نهاية رمضان، وتخرج طعاماً من قوت البلد قبل صلاة العيد كما جاء في الأحاديث الصحيحة، ومقصودها طعمة للمساكين وتطهير للصائم مما قد يقع في صيامه من لغو. وهي تختلف عن زكاة المال في سببها ووقتها ومقدارها، فلا تُغني إحداهما عن الأخرى.

من الأمور العملية التي تساعد على أداء الزكاة بصورة سليمة أن يحدد المسلم يوماً سنوياً ثابتاً لحساب ماله، فيجمع ما عنده من نقود وذهب وفضة وعروض تجارة، ويطرح الديون المستحقة عليه بحسب ما يفتي به أهل العلم، ثم يقارن المجموع بالنصاب. ويمكن أن يستعين بجهة موثوقة لتوزيع الزكاة إذا لم يعرف المستحقين، لأن تحري الأحق بها من تمام الأمانة. وليحرص على أن تصل إلى من يحتاجها فعلاً، دون منّ ولا أذى.

وأخيراً يجب التنبيه على أن هذه المسائل تتفاوت فيها اجتهادات العلماء بحسب المذاهب والعصر، وأن أحوال الناس المالية متنوعة. فهذا المقال لا يغني عن الاستفتاء، وإنما يقدم صورة عامة لفهم الزكاة وحكمتها ومصارفها. وكل من لديه مال بلغ النصاب فليسأل عن حالته بالتحديد من جهة إفتاء معتمدة في بلده قبل إخراج الزكاة.`,
  }),
  longformArticle({
    id: "longform-ramadan-preparation",
    title_ar: "الاستعداد لرمضان: خطة عملية للصيام والقيام وحفظ الوقت",
    title_en: "Preparing for Ramadan: A Practical Plan for Fasting, Night Prayer, and Time",
    slug: "ramadan-preparation-practical-plan",
    summary_ar: "دليل هادئ للاستعداد لشهر رمضان قبل قدومه: فهم مقصد الصيام، وتهيئة الجسد والوقت، وتنظيم القرآن والقيام والعشر الأواخر وزكاة الفطر.",
    summary_en: "A calm guide to preparing for Ramadan: purpose of fasting, body and time preparation, Quran, night prayer, and the last ten nights.",
    author: "فريق التحرير في ذِكر",
    tags: ["رمضان", "الصيام", "القيام", "ليلة القدر", "زكاة الفطر"],
    category_id: "tazkiyah",
    metadata: {
      references: [
        { url: "https://quran.com/2/183", title_ar: "القرآن الكريم: البقرة 183 — فرض الصيام", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/185", title_ar: "القرآن الكريم: البقرة 185 — شهر رمضان الذي أنزل فيه القرآن", source_type: "القرآن الكريم" },
        { url: "https://quran.com/97/1", title_ar: "القرآن الكريم: القدر — ليلة القدر", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/bukhari:1923", title_ar: "صحيح البخاري، حديث 1923: تسحروا فإن في السحور بركة", source_type: "السنة النبوية" },
      ],
    },
    content_en: `Ramadan is a month in which people's daily habits change a great deal: the times of eating, sleeping, working and worship. Whoever enters the month without preparation spends the first days trying to adapt, and part of the opportunity goes. Whoever prepares weeks ahead enters it with the fast already light on him and his resolve for worship already firm. What follows is a practical plan across the main sides of preparation, with the reminder that detailed rulings are taken from people of knowledge.

### First: understand what the month is for

God says in Surat al-Baqarah:

> O you who have believed, decreed upon you is fasting as it was decreed upon those before you that you may become righteous.
> — Quran 2:183, Sahih International

And He says of the month itself:

> The month of Ramaḍān [is that] in which was revealed the Qur’ān, a guidance for the people and clear proofs of guidance and criterion.
> — Quran 2:185, Sahih International

So the fast has two large purposes: building God-consciousness by restraining the self, and renewing the relationship with the Quran. Once a person keeps those two in front of him, judging his days becomes easy. Did I grow in restraint of my tongue, my anger and my habits? Did I grow closer to the Quran? If not, then the matter may be a busyness with appearances, with food and late nights.

### Second: prepare the body

Whoever wants to make the first days lighter can cut back on excess coffee and sugar before the month, bring his sleep into order gradually, and learn moderation in food. Those with chronic illness, those who take medicine regularly, and pregnant and nursing women should ask their doctor and people of knowledge before the month about their own case, because God has set the concession for those with a valid excuse. It is wrong for a person to burden himself with what harms him, and equally wrong to take the concession of not fasting without an excuse.

Al-Bukhari reports that the Prophet ﷺ commanded the suhur and said that there is blessing in it, so it should not be left. A few dates, water or light food is enough.

### Third: organise the time

Preparation succeeds when a person writes down a realistic schedule. Divide your day into blocks: work and study, rest, and worship. Set a fixed time for reading the Quran after a particular prayer, and estimate what you can manage in pages so that reading does not turn into a race for numbers. If you want to complete the whole Quran, work out the daily portion, and remember that understanding and reflection matter more than speed. Cut what can be cut of distractions, especially the phone, which takes hours out of a fasting person's day without his noticing.

### Fourth: the night prayer and the tarawih

The tarawih prayer is one of the well-known rites of Ramadan, and each person chooses what he can keep up. Whoever prays with the imam until he finishes has a great reward, and whoever cannot should at least not leave the night prayer altogether. A family can agree a shared time for prayer and reading, so that the young feel the worth of the month and learn worship by example. It helps to choose a nearby mosque that is easy on you, so that the effort is not spent on travel and crowding.

### Fifth: the last ten nights

The last ten nights of Ramadan are set apart by the Night of Decree, of which God says:

> The Night of Decree is better than a thousand months.
> — Quran 97:3, Sahih International

It has come in the Sunnah that it is to be looked for in the odd nights of the last ten. Many Muslims therefore increase in worship in them: night prayer, reading, supplication and seeking forgiveness. What matters is that a person does not neglect worship in the rest of the month, and does not tie the reward to a single night. Whoever passes these days with a present heart takes from them a good that is not measured by the quantity of acts alone.

### Sixth: charity and zakat al-fitr

Ramadan is a month of generosity, so it is good to set aside a monthly amount for charity and to think of feeding a fasting person or supporting someone in need. Zakat al-fitr is due from a Muslim at the end of the month, and it is given as food from the staple of the country before the Eid prayer, as the sound reports have it. It is better to give it well before the Eid so that it reaches those entitled to it in time. It is part of what the month is for: mutual support and comforting the poor.

### Seventh: guard the tongue and the conduct

The real fast includes abstaining from backbiting, lying, pointless argument and mistreating people. When a fasting person remembers, before he answers someone who provokes him, that he is fasting, that helps him hold his temper. Many people find that Ramadan teaches them how to be calm and how to bear pressure, and that is among the greatest fruits of the fast when its effect continues after the month.

### Eighth: after Ramadan

Preparation should not stop at the edge of the month. Choose one habit or two that you want to stay with you afterwards, such as a small daily portion of Quran, or fasting on Mondays and Thursdays, or one night of prayer each week, and give each a simple plan you can keep up. The deeds most beloved to God are the most constant, even if few, as the report has it. A believer does not worship God in one month only; he makes the month a station for putting the course of his life right.

### In short

Ramadan is an opportunity for whoever takes it, and the plan does not have to be perfect. It is enough that it be honest, realistic and gradual. Whoever cannot manage some of the acts should hold to what he can and ask his Lord for success, and should ask people of knowledge about individual rulings on travel, illness, making up missed fasts and expiation. This article is general guidance and not a fatwa.

### References

- Quran 2:183, 2:185 and 97:3, Sahih International, through the Quran.com API.
- Sahih al-Bukhari 1923, on the suhur: sunnah.com/bukhari:1923
- Sahih al-Bukhari 1503, on zakat al-fitr: sunnah.com/bukhari:1503
- Sahih al-Bukhari 6464, on the most constant of deeds: sunnah.com/bukhari:6464

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation of Sahih al-Bukhari. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar; questions on illness, travel, pregnancy and the amount of zakat al-fitr should be taken to people of knowledge in your country.`,
    content_ar: `رمضان شهر تتغير فيه عادات الناس اليومية تغيراً كبيراً: مواعيد الأكل والنوم والعمل والعبادة. ومن يدخل الشهر بلا استعداد يقضي الأيام الأولى في محاولة التكيف، فيفوته جزء من الفرصة. أما من يستعد قبل قدوم الشهر بأسابيع فيدخله وقد خفّ عليه الصيام وقوي عزمه على العبادة. وهذا المقال يقدم خطة عملية للاستعداد من الجوانب الرئيسية، مع التنبيه إلى أن الأحكام التفصيلية تؤخذ من أهل العلم.

أولاً: فهم المقصد. يقول الله تعالى في سورة البقرة إن الصيام كُتب على المؤمنين لعلهم يتقون، ويقول إن شهر رمضان هو الذي أنزل فيه القرآن هدى للناس. فللصيام مقصدان كبيران: بناء التقوى بضبط النفس، وتجديد العلاقة بالقرآن. وإذا جعل الإنسان هذين المقصدين أمام عينيه سهل عليه أن يحكم على أيامه: هل ازداد ضبطاً للسانه وغضبه وعاداته؟ هل ازداد قرباً من القرآن؟ فإن لم يكن، فلعل الأمر انشغال بالشكليات من طعام وسهر.

ثانياً: تهيئة الجسد. يستطيع من يريد أن يخفف على نفسه في الأيام الأولى أن يقلل الإفراط في القهوة والسكريات قبل الشهر، وأن ينتظم في النوم تدريجياً، وأن يتعلم الاعتدال في الطعام. ومن يعانون من أمراض مزمنة أو يتناولون أدوية بانتظام، أو الحوامل والمرضعات، ينبغي أن يسألوا الطبيب وأهل العلم قبل الشهر عن حالتهم، فقد جعل الله الرخصة لأصحاب الأعذار. ومن الخطأ أن يشق الإنسان على نفسه بما يضره، أو أن يتساهل في الفطر بلا عذر. وقد روى البخاري أن النبي ﷺ أمر بالسحور وقال إن فيه بركة، فلا ينبغي تركه، ويكفي فيه تمر أو ماء أو طعام خفيف.

ثالثاً: تنظيم الوقت. ينجح الاستعداد حين يكتب الإنسان جدولاً واقعياً. قسّم يومك إلى كتل: عمل ودراسة، وراحة، وعبادة. حدد وقتاً ثابتاً لقراءة القرآن بعد صلاة معينة، وقدّر ما تستطيع من الصفحات بحيث لا تتحول القراءة إلى سباق أرقام. وإذا كنت تريد ختمة كاملة فاحسب عدد الصفحات اليومية، وتذكر أن الفهم والتدبر أهم من السرعة. وقلل ما يمكن حذفه من المشتتات، وخصوصاً تصفح الهاتف الذي يسرق ساعات من يوم الصائم دون أن يشعر.

رابعاً: القيام والتراويح. صلاة التراويح من الشعائر المعروفة في رمضان، ويختار كل إنسان ما يستطيع الثبات عليه. من صلى مع الإمام حتى ينصرف فلله فضل عظيم، ومن لم يستطع فالمهم ألا يترك قيام الليل كله. ويمكن للأسرة أن تتفق على موعد مشترك للصلاة والقراءة، فيشعر الصغار بقيمة الشهر ويتعلمون العبادة بالقدوة. ويحسن أن يختار الإنسان مسجداً قريباً يريحه، فلا يضيع الجهد في السفر والازدحام.

خامساً: العشر الأواخر. تتميز العشر الأواخر من رمضان بليلة القدر التي قال الله عنها في سورة القدر إنها خير من ألف شهر. وقد جاء في السنة أنها تُلتمس في الوتر من العشر الأواخر. ولذلك يحرص كثير من المسلمين على تكثيف العبادة فيها من قيام وقراءة ودعاء واستغفار. والمهم ألا يُهمل الإنسان العبادة في بقية الشهر، وألا يربط الأجر بليلة واحدة. ومن عبر هذه الأيام بقلب حاضر كان له من الخير ما لا يقاس بكثرة الأعمال وحدها.

سادساً: الصدقة وزكاة الفطر. رمضان شهر الجود، فيحسن أن يخصص الإنسان مبلغاً شهرياً للصدقة، ويفكر في إفطار صائم أو كفالة محتاج. وتجب زكاة الفطر على المسلم عند نهاية الشهر، وتخرج طعاماً من قوت البلد قبل صلاة العيد كما جاء في الأحاديث الصحيحة. ويستحسن إخراجها قبل العيد بوقت كافٍ لتصل إلى مستحقيها. وهي من مقاصد الشهر في التكافل ومواساة الفقراء.

سابعاً: حفظ اللسان والسلوك. الصيام الحقيقي يشمل الامتناع عن الغيبة والكذب والجدال العقيم والإساءة إلى الناس. فإذا تذكر الصائم أنه صائم قبل أن يرد على مستفز، ساعده ذلك على ضبط أعصابه. ويجد كثير من الناس أن رمضان يعلمهم كيف يهدؤون ويصبرون على الضغوط، وهذا من أعظم ثمرات الصيام إذا استمر أثره بعد الشهر.

ثامناً: ما بعد رمضان. ينبغي ألا ينتهي الاستعداد عند حدود الشهر. فاختر عادة أو عادتين تريد أن تبقى معك بعد رمضان، مثل ورد قرآني يومي صغير، أو صيام الاثنين والخميس، أو قيام ليلة في الأسبوع، وخصص لها خطة بسيطة تقدر على الاستمرار فيها. فخير الأعمال أدومها وإن قلّ، كما جاء في الحديث، والمؤمن لا يعبد الله في شهر واحد فقط، بل يجعله محطة لإصلاح مسار حياته.

وفي الختام: رمضان فرصة لمن اغتنمها، ولا يلزم أن تكون الخطة مثالية. يكفي أن تكون صادقة وواقعية ومتدرجة. ومن عجز عن بعض الأعمال فليتمسك بما يستطيع وليسأل ربه التوفيق، وليستفت أهل العلم في الأحكام الفردية، من السفر والمرض والقضاء والكفارة، فالمقال إرشاد عام وليس فتوى.`,
  }),
  longformArticle({
    id: "longform-khushu-in-prayer",
    title_ar: "الخشوع في الصلاة: كيف نحضر قلوبنا ونحسّن صلاتنا؟",
    title_en: "Khushu in Prayer: Bringing the Heart Back to Salah",
    slug: "khushu-in-prayer-how-to-focus",
    summary_ar: "معنى الخشوع في الصلاة وأهميته، ومعوقاته الشائعة، وخطوات عملية قبل الصلاة وفي أثنائها لزيادة الحضور والطمأنينة.",
    summary_en: "The meaning of khushu, common obstacles, and practical steps before and during prayer.",
    author: "فريق التحرير في ذِكر",
    tags: ["الصلاة", "الخشوع", "الطمأنينة", "التزكية"],
    category_id: "tazkiyah",
    metadata: {
      references: [
        { url: "https://quran.com/23/1", title_ar: "القرآن الكريم: المؤمنون 1-2 — الذين هم في صلاتهم خاشعون", source_type: "القرآن الكريم" },
        { url: "https://quran.com/20/14", title_ar: "القرآن الكريم: طه 14 — وأقم الصلاة لذكري", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/45", title_ar: "القرآن الكريم: البقرة 45 — واستعينوا بالصبر والصلاة", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/muslim:482", title_ar: "صحيح مسلم، حديث 482: أقرب ما يكون العبد من ربه وهو ساجد", source_type: "السنة النبوية" },
      ],
    },
    content_en: `God says at the opening of Surat al-Muminun:

> Certainly will the believers have succeeded: They who are during their prayer humbly intent
> — Quran 23:1-2, Sahih International

The word in the verse is khushu. In the language it means stillness and humility, and in the prayer it means a present heart, limbs at rest, and a sense of the greatness of the One before whom the worshipper stands. The prayer is not movements performed quickly. It is a meeting with God that asks for preparation and attention. God commanded that prayer be established for His remembrance, saying to Moses in Surat Ta-Ha:

> Indeed, I am Allāh. There is no deity except Me, so worship Me and establish prayer for My remembrance.
> — Quran 20:14, Sahih International

The remembrance of God is the spirit of the prayer.

### Why it matters

Scholars say that the validity of the prayer hangs on its pillars and its outward conditions, while its perfection and its fruit hang on presence and understanding. A person may therefore perform his prayers at their times without full khushu: the prayer is valid, but he denies himself its fruit in refining his conduct and giving him calm. God says in Surat al-Ankabut:

> Recite, [O Muḥammad], what has been revealed to you of the Book and establish prayer. Indeed, prayer prohibits immorality and wrongdoing, and the remembrance of Allāh is greater.
> — Quran 29:45, Sahih International

If we do not find that effect, the thing to review is the way we pray, not to be surprised at the result.

### Speed is the first cause

Al-Bukhari and Muslim report the story of the man who entered the mosque and prayed quickly. The Prophet ﷺ told him to go back and pray, because he had not prayed, and he repeated it three times. Then he taught him to be at rest in his bowing, his prostration, his standing and his sitting. That teaches us that tranquillity is a pillar of the prayer. Whoever learns to settle a little in each position finds that his heart settles with him. What is asked is not an exhausting length, but that each limb come to rest in its place before moving on.

### Common obstacles

The mind being taken up with work and worries. Poor preparation. A great many distractions, from the phone or noise. And not understanding the meaning of what is recited in the prayer. Each of these has a practical remedy.

### Before the prayer

Take a few minutes of quiet after the call to prayer. Perform the ablution without hurrying, and bring to mind that you are purifying yourself to meet your Lord. Turn the phone off or put it on silent away from you. Choose a quiet place where you can. If you have something urgent, finish it before entering the prayer, and if food is on the table and you are very hungry, do not enter with a distracted self. Try to come to the prayer a little early rather than arriving out of breath, because coming early gives you room for remembrance and readiness.

### During the prayer

Concentrate on the meaning of the words of the Fatihah. The Fatihah is a dialogue between the servant and his Lord, as the sacred report in Sahih Muslim has it, and once you understand its meanings your presence changes. Then learn the meanings of the short surahs and of the words you say in bowing and prostration. You can vary the surahs you recite so that the recitation does not become mechanical. Look at the place of your prostration, keep your movement little, and do not turn aside.

In prostration in particular, the Prophet ﷺ said, as reported in Sahih Muslim, that the servant is never closer to his Lord than when he is prostrating, so let him supplicate much. Take the prostration as a place for an honest supplication in your own language.

### When thoughts wander

Do not despair. A wandering mind is normal and happens to everyone. What matters is not to give in to it: each time you notice, bring your focus back to the verse or the remembrance you are saying. One mistake is to think that every distraction invalidates the prayer or proves weak faith, so that a person falls into despair and gives up the effort. The right course is to continue and to train more. Khushu is acquired by practice, as every skill is.

### In daily life

Khushu is helped by cutting down on disobedience and on excessive amusement, because what fills the heart outside the prayer comes with it into the prayer. It is helped by reading the Quran with reflection outside the prayer, so that the verses become familiar to him. And it is helped by asking God for what the Quran asks for, the establishing of prayer and success in it.

### A small weekly aim

Set yourself one small aim each week: one week to concentrate on being at rest in the bowing and the prostration, one week to learn the explanation of a short surah you recite, one week to try praying at an earlier time with more quiet. If you pray with your family, give a minute after the prayer to remembrance and to asking one another what each of you understood. These small habits add up over time and build a better relationship with the prayer.

### In short

Khushu is a gift the believer asks of his Lord and works for the causes of. The prayer is a daily station that puts the heart back in order. God says in Surat al-Baqarah:

> And seek help through patience and prayer; and indeed, it is difficult except for the humbly submissive [to Allāh]
> — Quran 2:45, Sahih International

Whoever strives with himself in it finds its fruit: calm and strength. If you find the difficulty very heavy, or tiring whisperings, ask reliable people of knowledge, and do not load yourself with more than you can bear.

### References

- Quran 23:1-2, 20:14, 29:45 and 2:45, Sahih International, through the Quran.com API.
- Sahih al-Bukhari 793, the man who prayed hastily: sunnah.com/bukhari:793
- Sahih Muslim 395, the Fatihah as a dialogue between the servant and his Lord: sunnah.com/muslim:395
- Sahih Muslim 482, supplication in prostration: sunnah.com/muslim:482

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar; detailed questions should be taken to people of knowledge.`,
    content_ar: `قال الله تعالى في أول سورة المؤمنون إن المؤمنين قد أفلحوا، ثم وصف أول صفاتهم بأنهم في صلاتهم خاشعون. والخشوع في اللغة السكون والتذلل، وفي الصلاة هو حضور القلب وسكون الجوارح وتعظيم المصلي لمن يقف بين يديه. فالصلاة ليست حركات تؤدى بسرعة، بل لقاء مع الله يحتاج إلى استعداد وانتباه. وقد أمر الله بإقامة الصلاة لذكره فقال لموسى في سورة طه: وأقم الصلاة لذكري، فذكر الله هو روح الصلاة.

ما أهمية الخشوع؟ يقول العلماء إن صحة الصلاة تتعلق بأداء أركانها وشروطها الظاهرة، أما كمالها وثمرتها فتتعلق بالحضور والفهم. ولذلك قد يؤدي إنسان صلواته في وقتها بلا خشوع كامل، فتصح صلاته، لكنه يحرم نفسه من ثمرتها في تهذيب السلوك والطمأنينة. وقد قال الله في سورة العنكبوت إن الصلاة تنهى عن الفحشاء والمنكر. فإذا لم نجد هذا الأثر فعلينا أن نراجع كيفية صلاتنا لا أن نستغرب النتيجة.

من أهم أسباب ضعف الخشوع السرعة. روى البخاري ومسلم قصة الرجل الذي دخل المسجد فصلى صلاة سريعة، فقال له النبي ﷺ أن يرجع فيصلي لأنه لم يصل، وكرر ذلك ثلاث مرات، ثم علّمه أن يطمئن في ركوعه وسجوده وقيامه وجلوسه. وهذا يعلمنا أن الطمأنينة ركن في الصلاة. فمن تعلم أن يهدأ قليلاً في كل ركن وجد أن قلبه يهدأ معه. وليس المطلوب إطالة مرهقة، بل أن يستقر كل عضو في موضعه قبل الانتقال.

ومن المعوقات الشائعة: انشغال الذهن بالأعمال والهموم، وسوء الاستعداد، وكثرة المشتتات من الهاتف أو الضوضاء، وعدم فهم معاني ما يُقرأ في الصلاة. وكل واحد من هذه الأسباب له علاج عملي.

قبل الصلاة: خذ بضع دقائق للهدوء بعد الأذان. توضأ بتأنٍ، واستحضر أنك تتطهر للقاء ربك. أغلق الهاتف أو اجعله صامتاً بعيداً عنك. اختر مكاناً هادئاً ما أمكن. وإذا كان عليك أمر عاجل فأنجزه قبل الدخول في الصلاة، وإذا كان الطعام حاضراً وأنت جائع جداً فلا تدخل بنفس مشغولة. وحاول أن تبكّر إلى الصلاة قليلاً بدل أن تأتيها لاهثاً، فالتبكير يمنحك فرصة للذكر والتهيؤ.

أثناء الصلاة: ركّز على معنى كلمات الفاتحة. فالفاتحة حوار بين العبد وربه كما جاء في الحديث القدسي في صحيح مسلم، وإذا فهمت معانيها تغير حضورك. ثم تعلّم معاني قصار السور والأذكار التي تقولها في الركوع والسجود. ويمكنك أن تنوّع السور التي تقرؤها حتى لا تتحول القراءة إلى حفظ آلي. وانظر إلى موضع سجودك، واجعل حركتك قليلة، ولا تلتفت. وفي السجود خاصة قال النبي ﷺ كما في صحيح مسلم إن أقرب ما يكون العبد من ربه وهو ساجد، فأكثروا الدعاء. فاغتنم السجود بدعاء صادق بلغتك.

وإذا غلبتك الأفكار فلا تيأس. فالانشغال الذهني أمر طبيعي يصيب الجميع. المهم ألا تستسلم له، فكلما انتبهت أعد تركيزك إلى الآية أو الذكر الذي تقوله. ومن الأخطاء أن يظن المصلي أن كل شرود يبطل الصلاة أو يدل على ضعف الإيمان، فيصاب باليأس فيترك المجاهدة. والصواب أن تستمر وتزيد التدريب. فالخشوع يُكتسب بالممارسة كما تُكتسب كل مهارة.

وفي الحياة اليومية: يساعد على الخشوع أن يقلل الإنسان من المعاصي ومن اللهو الزائد، لأن ما يملأ القلب خارج الصلاة يحضر إليه داخلها. ويساعده كذلك أن يقرأ القرآن بتدبر خارج الصلاة، فتصير الآيات مألوفة عنده. وأن يدعو الله بما ورد في القرآن من طلب إقامة الصلاة والتوفيق إليها.

ومن الخطوات العملية البسيطة أن تحدد لنفسك هدفاً صغيراً كل أسبوع: مرة تركز على الطمأنينة في الركوع والسجود، ومرة تتعلم تفسير سورة قصيرة تقرؤها، ومرة تجرب الصلاة في وقت مبكر مع هدوء أكبر. وإذا كنت تصلي مع الأسرة فاجعلوا بعد الصلاة دقيقة للذكر وسؤال بعضكم ما فهمتم. فهذه العادات الصغيرة تتراكم مع الوقت وتبني علاقة أفضل بالصلاة.

وختاماً: الخشوع نعمة يطلبها المؤمن من ربه ويجتهد في أسبابها. والصلاة محطة يومية تعيد ترتيب القلب، وقد قال الله في سورة البقرة: واستعينوا بالصبر والصلاة وإنها لكبيرة إلا على الخاشعين. فمن جاهد نفسه فيها وجد ثمرتها طمأنينة وقوة. وإذا وجدت صعوبة شديدة أو وساوس مرهقة فاسأل أهل العلم الموثوقين ولا تحمّل نفسك فوق طاقتها.`,
  }),
  longformArticle({
    id: "longform-honoring-parents",
    title_ar: "بر الوالدين: مكانته في القرآن وصوره العملية في زمن الانشغال",
    title_en: "Honoring Parents: Its Status in the Quran and Practical Ways Today",
    slug: "honoring-parents-status-and-practical-ways",
    summary_ar: "بيان مكانة بر الوالدين في القرآن والسنة، وصوره العملية في الحياة المعاصرة، وكيف نتعامل مع الخلاف والبعد والكبر والبر بعد وفاتهما.",
    summary_en: "The status of honoring parents in the Quran and Sunnah and practical ways to do so, including disagreement, distance, old age, and after their death.",
    author: "فريق التحرير في ذِكر",
    tags: ["بر الوالدين", "الأسرة", "الأخلاق", "الإحسان"],
    category_id: "tazkiyah",
    metadata: {
      references: [
        { url: "https://quran.com/17/23", title_ar: "القرآن الكريم: الإسراء 23-24 — وبالوالدين إحسانا", source_type: "القرآن الكريم" },
        { url: "https://quran.com/31/14", title_ar: "القرآن الكريم: لقمان 14-15 — وصينا الإنسان بوالديه", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/bukhari:5971", title_ar: "صحيح البخاري، حديث 5971: من أحق الناس بحسن صحابتي", source_type: "السنة النبوية" },
      ],
    },
    content_en: `The Quran places kindness to parents very high, so high that it joins it to the worship of God alone in more than one place:

> And your Lord has decreed that you worship not except Him, and to parents, good treatment. Whether one or both of them reach old age [while] with you, say not to them [so much as], "uff," and do not repel them but speak to them a noble word.
> — Quran 17:23, Sahih International

That pairing of God's greatest right with the right of parents shows the standing of birr al-walidayn, dutiful kindness to parents, in Islam. The verses that follow set out the details of the conduct: the old age in which parents may become a burden on their children, the command not to say "uff" to them and not to drive them away, to speak to them a noble word, to lower the wing of humility out of mercy, and to supplicate for them:

> And lower to them the wing of humility out of mercy and say, "My Lord, have mercy upon them as they brought me up [when I was] small."
> — Quran 17:24, Sahih International

In Surat Luqman, God reminds us of what the mother carried:

> And We have enjoined upon man [care] for his parents. His mother carried him, [increasing her] in weakness upon weakness, and his weaning is in two years. Be grateful to Me and to your parents; to Me is the [final] destination.
> — Quran 31:14, Sahih International

Kindness here is not a bare duty. It is a return for someone who spent his effort on raising you. The same passage sets an important limit: if the parents were to command the worship of something besides God, the child does not obey them, but he still accompanies them in this world with appropriate kindness:

> But if they endeavor to make you associate with Me that of which you have no knowledge, do not obey them but accompany them in [this] world with appropriate kindness
> — Quran 31:15, Sahih International

A disagreement over belief does not cancel the duty of kindness and good conduct. That shows the balance Islam holds between firmness on what is true and good character towards people.

### In the Sunnah

Al-Bukhari and Muslim report that a man came to the Prophet ﷺ and asked who is most deserving of his good companionship. He said: "Your mother." The man asked, then who? He said: "Your mother." He asked again, then who? He said: "Your mother." He asked a fourth time, and he said: "Your father."

The mother is put first because of the greater effort and tenderness, while the father's right remains whole. Nothing in it diminishes the father; the point is to wake children to the size of the mother's right in particular.

### What kindness looks like in practice

Some people imagine that kindness to parents means spending money on them. The truth is wider than that. It is good speech and a gentle manner, so that the voice is not raised and impatience is not shown. It is time: visiting, calling, and taking an interest in what makes them happy and what worries them. It is listening to their stories even when they repeat them. It is money when they need it, given without reminding them of it. It is physical service in illness and old age, and patience with the change in their tempers. It is supplication for them, for their right guidance and their forgiveness. It is good to take care of their health too, going with them to the doctor and following up their medicine, because that is among the greatest forms of loyalty.

### When life is busy and far away

Whoever lives far from his parents can call them regularly, set a fixed time for a video call, send them what pleases them, and make sure to visit in the holidays. Whoever lives near them should not let nearness become the reason for falling short, but should be present at the occasions and in the hard times. Where there are brothers and sisters, the better course is to cooperate and share the roles instead of arguing over who carries more, because disagreement between siblings hurts the parents a great deal.

### When you disagree with them

The two generations may differ in opinion and in way of life, and parents may ask for something that is hard to carry out. The good conduct in that case is for the son or daughter to explain their position gently, without cutting off the conversation, choosing a suitable time, and trying to find a middle course. If they cannot do what was asked, they apologise with courtesy and do not treat them badly. If what is asked involves disobedience to God, then there is no obedience to a created being in disobedience to the Creator, but kindness in speech and in treatment remains. Where a family disagreement is large, there is no harm in asking a trusted elder of the family to reconcile between them.

### After they have died

Among the important forms of kindness is what comes after death. Muslim reports that the finest act of goodness on the part of a son is to treat kindly the loved ones of his father. So kindness continues through supplication for them and seeking forgiveness for them, through carrying out their bequests in what does not contradict the law, through keeping ties with their relatives and their friends, through giving charity on their behalf, and through the son doing good work whose effect lasts. Some people regret after their parents die that they fell short, and the remedy is to increase in supplication, charity and good work, and to be good to those who remain of their family.

### Where childhood was hard

It should not be forgotten that some people suffered cruelty or neglect from their parents in childhood and may find kindness difficult. Islam has a balanced direction here: the duty of kindness remains according to ability, but a person is not required to expose himself to psychological or physical harm, and he may set suitable limits in dealing with them while continuing in courtesy and supplication. In such cases it is better to consult a scholar or a trusted family counsellor who understands the details of the situation.

### In short

Kindness to parents is a worship that repeats every day in a word, a touch and an attention. It is not an annual occasion. Whoever wants to begin should choose one simple step today: a call he had not intended to make, a visit he had postponed, or an honest supplication for them after the prayer. These small, continuing acts are what build a strong relationship and open the doors of good in this world and the next. Questions about a particular situation should be taken to people of knowledge; this article is general and not an individual fatwa.

### References

- Quran 17:23-24 and 31:14-15, Sahih International, through the Quran.com API.
- Sahih al-Bukhari 5971 and Sahih Muslim 2548, who is most deserving of good companionship: sunnah.com/bukhari:5971 and sunnah.com/muslim:2548
- Sahih Muslim 2552, kindness to the loved ones of one's father: sunnah.com/muslim:2552

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar.`,
    content_ar: `يضع القرآن الكريم الإحسان إلى الوالدين في مرتبة عالية جداً، حتى إنه يقرنه بتوحيد الله في أكثر من موضع. يقول الله تعالى في سورة الإسراء: وقضى ربك ألا تعبدوا إلا إياه وبالوالدين إحساناً. وهذا القرن بين أعظم حق لله وحق الوالدين يدل على مكانة البر في الإسلام. ثم يبين الله تفاصيل الأدب في الآيات التالية، فيذكر حالة الكبر التي قد يثقل فيها الوالدان على أولادهما، ويأمر بألا نقول لهما أفّ ولا ننهرهما، وأن نقول لهما قولاً كريماً، وأن نخفض لهما جناح الذل من الرحمة، وأن ندعو لهما: ربّ ارحمهما كما ربياني صغيراً.

وفي سورة لقمان يذكّر الله بما تحمّلته الأم من جهد وتعب، فيقول إنها حملته وهناً على وهن، وفصاله في عامين. فالبر هنا ليس واجباً مجرداً، بل ردّ جميل لمن بذل جهده في التربية. وتشير الآية نفسها إلى حدّ مهم: لو أمر الوالدان بالشرك بالله فلا يطيعهما الابن، لكنه يظل يصاحبهما في الدنيا معروفاً. فالخلاف في أمر عقدي لا يلغي واجب الإحسان والأدب في المعاملة. وهذا يدل على سعة التوازن في الإسلام بين الثبات على الحق وحسن الخلق.

وفي السنة النبوية روى البخاري ومسلم أن رجلاً جاء إلى النبي ﷺ فسأله من أحق الناس بحسن صحابتي، فقال أمك، قال ثم من، قال أمك، قال ثم من، قال أمك، قال ثم من، قال أبوك. وفي هذا الحديث تقديم للأم لأنها أكثر عناء وحنواً، مع بقاء حق الأب كاملاً. وليس في ذلك انتقاص من الأب، فالمقصود تنبيه الأبناء إلى عظم حق الأم بصفة خاصة.

كيف يكون البر عملياً؟ يتصور بعض الناس أن البر مقصور على الإنفاق، والحقيقة أنه أوسع من ذلك. هو حسن الكلام ولين الجانب، فلا يرتفع الصوت ولا تُظهر الضجر. وهو الوقت: زيارة ومكالمة واهتمام بما يحبانه ويقلقهما. وهو الإصغاء إلى حكاياتهما ولو تكررت. وهو المال إذا احتاجا، من غير منّ. وهو الخدمة البدنية عند المرض والكبر، والصبر على تغيّر طباعهما. وهو الدعاء لهما بالصلاح والمغفرة. ويفضل أن يعتني الإنسان بصحتهما فيصحبهما للطبيب ويتابع أدويتهما، فهذه من أعظم صور الوفاء.

وفي زمن الانشغال والسفر تتعدد التحديات. من يعيش بعيداً عن والديه يمكنه أن يتصل بهما بانتظام، ويخصص وقتاً ثابتاً للاتصال المرئي، ويرسل لهما ما يفرحهما، ويحرص على زيارتهما في الإجازات. ومن يسكن قريباً منهما فلا يجعل القرب سبباً للتقصير، بل يحرص على أن يكون حاضراً في المناسبات والأوقات الصعبة. وإذا كان هناك إخوة، فالأحسن أن يتعاونوا ويتقاسموا الأدوار بدل أن يتنازعوا من يتحمل أكثر، فالخلاف بين الإخوة يضر الوالدين كثيراً.

وماذا عن الخلاف مع الوالدين؟ قد يختلف الجيلان في الآراء وأسلوب الحياة، وقد يطلب الوالدان شيئاً يصعب تنفيذه. الأدب في هذه الحالة أن يشرح الابن موقفه بلطف، ولا يقطع الحوار، وأن يختار الوقت المناسب، وأن يحاول إيجاد حل وسط. وإن لم يستطع تنفيذ ما طلباه فيعتذر بأدب ولا يسيء إليهما. وإذا كان في الأمر معصية لله فلا طاعة لمخلوق في معصية الخالق، ولكن يبقى الإحسان في القول والمعاملة. وإذا كان في الأسرة خلاف كبير فلا بأس بالاستعانة بحكيم موثوق من الأقارب ليصلح بينهم.

ومن الصور المهمة للبر بعد الوفاة. يدل الحديث الذي رواه مسلم أن من أبرّ البرّ أن يصل الرجل أهل ودّ أبيه بعد أن يولّي. فيستمر البر بالدعاء لهما والاستغفار، وإنفاذ وصيتهما بما لا يخالف الشرع، وصلة أرحامهما وأصدقائهما، والتصدق عنهما، وأن يعمل الابن عملاً صالحاً يبقى أثره. وبعض الناس يندمون بعد وفاة والديهم على تقصير سابق، والعلاج أن يكثروا من الدعاء والصدقة والعمل الصالح، وأن يحسنوا إلى من بقي من أهلهما.

ولا ينبغي أن ننسى أن بعض الناس عانوا في طفولتهم من قسوة أو إهمال من والديهم، وقد يجدون صعوبة في البر. وللإسلام في ذلك توجيه متوازن: يبقى الواجب في الإحسان بقدر الاستطاعة، لكن لا يلزم الإنسان أن يعرّض نفسه لضرر نفسي أو جسدي، ويمكنه أن يحدد حدوداً مناسبة للتعامل مع الاستمرار في الأدب والدعاء. وفي مثل هذه الحالات يُستحسن أن يستشير عالماً أو مرشداً أسرياً موثوقاً يفهم تفاصيل الحال.

والخلاصة أن بر الوالدين عبادة تتكرر كل يوم في الكلمة واللمسة والاهتمام، وليس مناسبة سنوية. ومن أراد أن يبدأ فليختر اليوم خطوة بسيطة: مكالمة لم يكن ينوي إجراءها، أو زيارة مؤجلة، أو دعاء صادقاً لهما بعد الصلاة. فهذه الأعمال الصغيرة المتواصلة هي التي تصنع علاقة قوية، وتفتح أبواب الخير في الدنيا والآخرة. وللمسائل الخاصة بحالة معينة يُرجع إلى أهل العلم، فهذا المقال عام وليس فتوى فردية.`,
  }),
  longformArticle({
    id: "longform-patience-sabr",
    title_ar: "الصبر في القرآن: أنواعه وكيف نتدرب عليه في ضغوط الحياة",
    title_en: "Patience in the Quran: Its Types and How to Train It Under Pressure",
    slug: "patience-sabr-in-the-quran-types-and-training",
    summary_ar: "معنى الصبر في القرآن والسنة، وأنواعه الثلاثة، وكيف يختلف عن السلبية، مع خطوات عملية للتعامل مع المصائب والضغوط اليومية.",
    summary_en: "The meaning and three types of sabr, how it differs from passivity, and practical steps for hardship and daily pressure.",
    author: "فريق التحرير في ذِكر",
    tags: ["الصبر", "التزكية", "الابتلاء", "الأخلاق"],
    category_id: "tazkiyah",
    metadata: {
      references: [
        { url: "https://quran.com/2/153", title_ar: "القرآن الكريم: البقرة 153 — استعينوا بالصبر والصلاة", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/155", title_ar: "القرآن الكريم: البقرة 155-157 — ولنبلونكم بشيء من الخوف", source_type: "القرآن الكريم" },
        { url: "https://quran.com/39/10", title_ar: "القرآن الكريم: الزمر 10 — إنما يوفى الصابرون أجرهم بغير حساب", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/muslim:2999", title_ar: "صحيح مسلم، حديث 2999: عجباً لأمر المؤمن", source_type: "السنة النبوية" },
      ],
    },
    content_en: `Patience is among the most repeated words in the Quran, and it comes in varied settings: patience in obedience, patience against disobedience, and patience under painful decrees. In the language it means holding back and restraining, and in the religious sense it means holding the self back from panic and complaint and from what does not please God. Whoever reflects on the verses finds that God made patience a means of seeking help:

> O you who have believed, seek help through patience and prayer. Indeed, Allāh is with the patient.
> — Quran 2:153, Sahih International

Patience, then, is not passive waiting. It is an inner strength the believer draws on against hardship.

### The three kinds

Scholars name three. The first is patience in obedience: that a person hold steady in prayer, fasting and kindness to parents despite laziness and boredom, because obedience needs struggle and continuity. The second is patience against disobedience: that a Muslim keep away from backbiting, lying, unlawful looking and the like when his self calls him to them, and that needs restraint of appetite. The third is patience under affliction: that he bear loss, illness or a setback without complaining against God's decree, while still taking the lawful means to remove the harm. Each kind needs a different training, and a person may be strong in one and weak in another.

God says in Surat al-Baqarah that He tests people with something of fear and hunger and loss of wealth and lives and fruits, and then gives good tidings to the patient:

> Who, when disaster strikes them, say, "Indeed we belong to Allāh, and indeed to Him we will return."
> — Quran 2:156, Sahih International

Testing is a running law of this life; no one escapes it, and what looks like good may carry harm and the reverse. The believer does not wish for affliction, but when it comes he holds firm and does what is required of him.

Muslim reports that the Prophet ﷺ said that the affair of the believer is wonderful, for all of it is good, and that is for no one but the believer: if something delightful comes to him he is grateful and it is good for him, and if hardship comes to him he is patient and it is good for him.

### Patience does not mean hiding grief

Al-Bukhari reports that the Prophet's eyes shed tears at the death of his son Ibrahim, and that he said: the eyes shed tears and the heart grieves, and we do not say except what pleases our Lord. Grief and weeping are natural mercy and do not contradict patience. What contradicts it is objecting to God's decree, or the wailing and tearing of clothes that the reports forbid, or giving way to despair and abandoning one's duties. The Prophet ﷺ said that patience is at the first stroke of a calamity, meaning that the real steadiness shows in the first moment.

Nor does patience mean leaving work or accepting injustice. Whoever is ill should seek treatment. Whoever is wronged may claim his right by lawful means. Whoever faces a problem should look for its solution. Patience means doing what one can with a steady heart and a tongue that does not complain, and not wasting one's strength on panic. The difference between patience and passivity is that the patient person acts and then relies on God, while the passive one leaves the work and explains it away as fate.

### Training for it day by day

First, through knowledge: to learn that every hardship has an end, that God is with the patient, and that the reward for patience is beyond measure:

> Indeed, the patient will be given their reward without account
> — Quran 39:10, Sahih International

Second, by managing reactions: when angry, take a deep breath, remember God, change your position, and put the decision off until you are calm. Third, through supplication and prayer, which are among the greatest things help is sought by. Fourth, by reflecting on the stories of the patient, such as Ayyub, peace be upon him, who was tried in his body, his family and his wealth, and was patient. Fifth, through good company that reminds one of God and helps one to bear.

Among the practical exercises is to pick one small situation each day to train in: waiting in a queue calmly, answering an irritating word with a kind one, finishing a heavy piece of work without grumbling. The spiritual muscle grows with steady exercise as the physical one does. It is better to review at the end of the day what went well and what did not, without flogging yourself.

### When the affliction is large

For someone going through a great loss, or a chronic illness: there is no harm in seeking psychological and social support and specialist advice. That does not contradict patience; it is part of taking the means. Severe grief is a human state that needs time and care, and talking to a trusted person or a specialist can help. In Islam people carry one another's burdens, and the one struck by affliction is not left alone.

### In short

Patience is not only a trait we are born with. It is a skill built by learning and struggle, and its fruit is calm in the heart, strength in facing life, and a great reward with God. Whoever wants to go further into its rulings and its manners should turn to reliable works of spiritual refinement and religious learning, and on difficult individual cases should ask people of knowledge and of specialised experience.

### References

- Quran 2:153, 2:155-156 and 39:10, Sahih International, through the Quran.com API.
- Sahih Muslim 2999, the believer's affair is all good: sunnah.com/muslim:2999
- Sahih al-Bukhari 1303, the Prophet's tears for Ibrahim: sunnah.com/bukhari:1303
- Sahih al-Bukhari 1283, patience at the first stroke of a calamity: sunnah.com/bukhari:1283

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar.`,
    content_ar: `الصبر من أكثر الكلمات التي ترددت في القرآن الكريم، وجاء في سياقات متنوعة: صبر على الطاعة، وصبر عن المعصية، وصبر على الأقدار المؤلمة. وهو في اللغة الحبس والمنع، وفي الشرع حبس النفس عن الجزع والتسخط وعن ما لا يرضي الله. ومن يتأمل الآيات يجد أن الله جعل الصبر وسيلة للاستعانة فقال في سورة البقرة: يا أيها الذين آمنوا استعينوا بالصبر والصلاة إن الله مع الصابرين. فالصبر ليس انتظاراً سلبياً، بل قوة داخلية يستعين بها المؤمن على الصعاب.

أنواع الصبر ثلاثة يذكرها العلماء. الأول الصبر على الطاعة: أن يثبت الإنسان على الصلاة والصيام وبر الوالدين رغم الكسل والملل، فالطاعة تحتاج إلى مجاهدة واستمرار. الثاني الصبر عن المعصية: أن يمتنع المسلم عن الغيبة والكذب والنظر الحرام ونحوها حين تدعوه نفسه إليها، وهذا يحتاج إلى ضبط للشهوات. الثالث الصبر على المصائب: أن يتحمل ما يصيبه من فقد أو مرض أو خسارة دون أن يتسخط على قدر الله، مع بذل الأسباب المشروعة في دفع الضرر. وكل نوع منها يحتاج إلى تدريب مختلف، وقد يكون الإنسان قوياً في أحدها ضعيفاً في الآخر.

ويقول الله في سورة البقرة إنه يبتلي الناس بشيء من الخوف والجوع ونقص من الأموال والأنفس والثمرات، ثم يبشر الصابرين الذين إذا أصابتهم مصيبة قالوا إنا لله وإنا إليه راجعون. فالابتلاء سنة جارية، لا ينجو منها أحد، وقد يكون خيراً في ظاهره شراً أو العكس. والمؤمن لا يتمنى البلاء، لكنه إذا وقع به ثبت وقام بما يجب عليه. وقد روى مسلم أن النبي ﷺ قال إن أمر المؤمن عجب، فإن أمره كله له خير، وليس ذلك لأحد إلا للمؤمن: إن أصابته سراء شكر فكان خيراً له، وإن أصابته ضراء صبر فكان خيراً له.

هل الصبر يعني أن نكتم الحزن؟ لا. فقد جاء في صحيح البخاري أن النبي ﷺ دمعت عيناه عند وفاة ابنه إبراهيم، وقال إن العين تدمع والقلب يحزن ولا نقول إلا ما يرضي ربنا. فالحزن والبكاء من الرحمة الطبيعية ولا ينافيان الصبر. ما ينافي الصبر هو الاعتراض على قضاء الله، أو النياحة وشق الثياب مما ورد النهي عنه، أو الاستسلام لليأس وترك الواجبات. وقد قال النبي ﷺ إن الصبر عند الصدمة الأولى، أي إن الثبات الحقيقي يظهر في اللحظة الأولى للمصيبة.

وكذلك لا يعني الصبر ترك العمل أو قبول الظلم. فمن مرض فليتداوَ، ومن ظُلم فله أن يطلب حقه بالطرق المشروعة، ومن واجه مشكلة فليبحث عن حلها. الصبر يعني أن يفعل الإنسان ما يستطيع بقلب ثابت ولسان غير شاكٍ، وألا يضيع طاقته في الجزع. والفرق بين الصبر والسلبية أن الصابر يعمل ويتوكل، أما السلبي فيترك العمل ويعلل ذلك بالقدر.

كيف نتدرب على الصبر في الحياة اليومية؟ أولاً بالمعرفة: أن نتعلم أن لكل شدة نهاية، وأن الله مع الصابرين، وأن الأجر على الصبر مضاعف كما في قوله تعالى في سورة الزمر إن الصابرين يوفون أجرهم بغير حساب. ثانياً بتنظيم ردود الفعل: عند الغضب خذ نفساً عميقاً، واذكر الله، وغيّر وضعك، وأجّل القرار حتى تهدأ. ثالثاً بالدعاء والصلاة، فهما من أعظم ما يستعان به. رابعاً بالتأمل في قصص الصابرين، كأيوب عليه السلام الذي ابتلي في جسده وأهله وماله فصبر. خامساً بالصحبة الصالحة التي تذكر بالله وتساعد على التحمل.

ومن التدريبات العملية أن يختار الإنسان موقفاً صغيراً يومياً يتدرب فيه على الصبر: الانتظار في الطابور بهدوء، أو الرد على كلمة مزعجة بكلمة طيبة، أو إكمال عمل ثقيل بلا تذمر. فالعضلة الروحية تقوى بالتمرين المستمر كما تقوى العضلات البدنية. ومن الأفضل أن يراجع في آخر اليوم ما نجح فيه وما أخفق، من غير جلد للذات.

ولمن يمر بمصيبة كبيرة فقداً أو مرضاً مزمناً: لا بأس بطلب الدعم النفسي والاجتماعي والاستشارة المتخصصة، فهذا لا يتعارض مع الصبر بل هو من الأخذ بالأسباب. والحزن الشديد حالة إنسانية تحتاج إلى وقت ورعاية، وقد يساعد الحديث مع شخص موثوق أو مختص. وفي الإسلام تعاون على تحمل الأعباء، فلا يُترك المصاب وحده.

وخلاصة القول أن الصبر ليس صفة نولد بها فحسب، بل هو مهارة تُبنى بالتعلم والمجاهدة، وثمرته سكينة في القلب وقوة في مواجهة الحياة وأجر عظيم عند الله. ومن أراد التوسع في أحكامه وآدابه فليرجع إلى كتب التزكية والعلم الشرعي الموثوقة، وفي ما يتعلق بالحالات الفردية الصعبة فليسأل أهل العلم والاختصاص.`,
  }),
  longformArticle({
    id: "longform-seerah-timeline",
    title_ar: "السيرة النبوية في مراحلها: خط زمني مبسط ودروس من كل مرحلة",
    title_en: "The Prophetic Seerah in Stages: A Simple Timeline and Lessons from Each Stage",
    slug: "prophetic-seerah-timeline-and-lessons",
    summary_ar: "عرض مرحلي للسيرة النبوية من المولد إلى الوفاة: المرحلة المكية والهجرة والمرحلة المدنية وأهم الأحداث، مع دروس عملية في كل مرحلة.",
    summary_en: "A staged overview of the Seerah from birth to passing, the Makkan period, Hijrah, Madinan period, and lessons from each stage.",
    author: "فريق التحرير في ذِكر",
    tags: ["السيرة النبوية", "الهجرة", "التاريخ الإسلامي", "الدروس"],
    category_id: "history",
    metadata: {
      references: [
        { url: "https://quran.com/96/1", title_ar: "القرآن الكريم: العلق 1-5 — أول ما نزل من القرآن", source_type: "القرآن الكريم" },
        { url: "https://quran.com/48/1", title_ar: "القرآن الكريم: الفتح 1 — إنا فتحنا لك فتحا مبينا", source_type: "القرآن الكريم" },
        { url: "https://quran.com/33/21", title_ar: "القرآن الكريم: الأحزاب 21 — لقد كان لكم في رسول الله أسوة حسنة", source_type: "القرآن الكريم" },
      ],
    },
    content_en: `The prophetic biography is not a historical story told for entertainment. It is the practical application of revelation in the life of one man and one community. God says in Surat al-Ahzab:

> There has certainly been for you in the Messenger of Allāh an excellent pattern for anyone whose hope is in Allāh and the Last Day and [who] remembers Allāh often.
> — Quran 33:21, Sahih International

When we read the seerah in its stages we understand how the call unfolded, and how the Prophet ﷺ dealt with difficulties and with openings. What follows is a plain timeline of the major events, with the reminder that the details of some dates differ between historians, and that deep reading needs the recognised works of seerah.

### Stage one: before the call

The Prophet ﷺ was born in Mecca in the Year of the Elephant, as is well known among the people of seerah. His father died before his birth or shortly after it, and his mother died while he was small, so his grandfather Abd al-Muttalib took charge of him and then his uncle Abu Talib. He was known among his people for truthfulness and trustworthiness, to the point that they called him al-Sadiq al-Amin, the truthful and the trustworthy. He married Khadijah, may God be pleased with her, and before that he was an honest trader. He used to worship in the cave of Hira before the revelation came to him.

This stage teaches the importance of character before the call. People bore witness to his good character before he called them to anything.

### Stage two: the call in Mecca

The revelation came to him in the cave of Hira when he was forty years old, and the first of the Quran to come down was:

> Recite in the name of your Lord who created
> — Quran 96:1, Sahih International

He then called to the faith quietly, and Khadijah, Abu Bakr, Ali and Zayd, may God be pleased with them, believed, along with others. Then he was commanded to call openly. Quraysh hardened in harm and in pressure, including the boycott of the clan that lasted years. Some of the Companions migrated to Abyssinia to keep their religion. In the tenth year of the call Khadijah and his uncle Abu Talib died, and it was named the Year of Sorrow. In this period came the night journey and the ascension, in which the prayer was made obligatory.

The lessons of this stage are many: patience under harm, building the community of believers on belief, holding to what is true without violence, and turning to God in hardship.

### Stage three: the migration to Medina

After the two pledges of Aqabah with the people of Medina, God permitted the migration, and the Prophet ﷺ migrated with Abu Bakr al-Siddiq, may God be pleased with him, and reached the city later known as Medina. The migration was the beginning of the Hijri calendar, which the Companions adopted in the caliphate of Umar ibn al-Khattab. The first things the Prophet ﷺ did in Medina were to build the mosque, to pair the emigrants with the helpers of Medina, and to write a document setting the relations between the people of the city.

There is an important lesson in this: building a community begins with worship, brotherhood and organisation before force.

### Stage four: defence

In Medina there were major battles in the context of defending the new community, among them Badr in the second year after the migration, in Ramadan; Uhud in the third year; and the trench, or the confederates, in the fifth year. In these events there are lessons in planning, in consultation, in bearing responsibility and in learning from mistakes. The Muslims took the advice to dig the trench, for example, and the Prophet ﷺ relied on consultation. They learned from Uhud that departing from instructions can lead to loss, but that loss did not destroy the community; it refined it.

### Stage five: Hudaybiyah and the conquest of Mecca

In the sixth year after the migration the Prophet ﷺ set out with his Companions for the lesser pilgrimage, and Quraysh stopped them, and the treaty known as Hudaybiyah was made. Some of the Companions saw its terms as hard on the surface, but God named it a clear conquest:

> Indeed, We have given you, [O Muḥammad], a clear conquest
> — Quran 48:1, Sahih International

In the truce the call spread and the number entering Islam grew. Then in the eighth year came the conquest of Mecca, and the Prophet ﷺ entered it in humility and pardoned its people after they had driven him out. That is a great lesson in pardon and in merciful leadership.

### Stage six: the farewell pilgrimage and the death

The Prophet ﷺ performed the pilgrimage in the tenth year after the migration, and delivered the farewell sermon in which he entrusted the people with the sanctity of blood, wealth and honour, with the rights of women and with justice between people. He died ﷺ in Medina in the eleventh year after the migration, in the month of Rabi al-Awwal, having delivered the message and discharged the trust. After his death Abu Bakr al-Siddiq, may God be pleased with him, took charge of the affairs of the community, the first of the rightly guided caliphs.

### Making it useful

To benefit from these stages in our own lives we need three things. First, to tie each event to the value it teaches: truthfulness before the call, patience in Mecca, organisation in Medina, pardon at the conquest. Second, to tell the soundly established reports apart from what historians differ over, and to go back to reliable sources instead of relying on stories passed around without a chain. Third, to apply the meanings to our own situation with wisdom, without turning historical events into a licence for rulings made without understanding.

A family can read one stage each week and then discuss a question: which situation did we admire, and how do we put its character into practice in our home? That turns the seerah into a way of life rather than information.

### References

- Quran 33:21, 96:1 and 48:1, Sahih International, through the Quran.com API.
- The events and their order follow the standard outline of the seerah as it is set out in the recognised works; where historians differ over a date, the article says so rather than choosing one silently.

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa; for detail, turn to the recognised works of seerah and to people of knowledge where something is unclear.`,
    content_ar: `السيرة النبوية ليست قصة تاريخية للتسلية فقط، بل هي تطبيق عملي للوحي في حياة إنسان ومجتمع. قال الله تعالى في سورة الأحزاب: لقد كان لكم في رسول الله أسوة حسنة. وحين نقرأ السيرة بترتيب المراحل نفهم كيف تدرجت الدعوة، وكيف تعامل النبي ﷺ مع الصعوبات والفرص. وهذا المقال يقدم خطاً زمنياً مبسطاً للأحداث الكبرى، مع التنبيه إلى أن تفاصيل التواريخ تختلف أحياناً بين المؤرخين، وأن القراءة العميقة تحتاج إلى كتب السيرة المعتمدة.

المرحلة الأولى: ما قبل البعثة. وُلد النبي ﷺ في مكة المكرمة في عام الفيل كما اشتهر عند أهل السيرة، وتوفي والده قبل ولادته أو بعدها بقليل، وتوفيت أمه وهو صغير، فكفله جده عبد المطلب ثم عمه أبو طالب. وعُرف في قومه بالصدق والأمانة، حتى لقبوه الصادق الأمين. وتزوج من خديجة رضي الله عنها وكان قبل ذلك تاجراً أميناً. وكان يتعبد في غار حراء قبل أن يأتيه الوحي. وهذه المرحلة تعلّمنا أهمية الأخلاق قبل الدعوة، فقد كان الناس يشهدون له بحسن الخلق قبل أن يدعوهم.

المرحلة الثانية: البعثة والدعوة في مكة. جاءه الوحي في غار حراء وهو في الأربعين من عمره، وكان أول ما نزل من القرآن قوله تعالى في سورة العلق: اقرأ باسم ربك الذي خلق. ثم بدأ الدعوة سراً، فآمنت خديجة وأبو بكر وعلي وزيد رضي الله عنهم وغيرهم، ثم أُمر بالجهر بالدعوة. واشتدت قريش في الأذى والتضييق، ومنه حصار الشعب الذي دام سنين. وهاجر بعض الصحابة إلى الحبشة فراراً بدينهم. وفي العام العاشر من البعثة توفيت خديجة وعمه أبو طالب فسُمي عام الحزن. وحدثت في هذه الفترة رحلة الإسراء والمعراج التي فُرضت فيها الصلاة. ودروس هذه المرحلة كثيرة: الصبر على الأذى، وبناء الجماعة المؤمنة على العقيدة، والثبات على الحق دون عنف، واللجوء إلى الله في الشدة.

المرحلة الثالثة: الهجرة إلى المدينة. بعد بيعتي العقبة مع أهل المدينة، أذن الله بالهجرة، فهاجر النبي ﷺ مع أبي بكر الصديق رضي الله عنه، ووصل إلى المدينة التي عُرفت بعد ذلك بالمدينة المنورة. وكانت الهجرة بداية التقويم الهجري الذي أقره الصحابة في خلافة عمر بن الخطاب. وأول ما فعله النبي ﷺ في المدينة بناء المسجد النبوي، والمؤاخاة بين المهاجرين والأنصار، وكتابة وثيقة تنظّم العلاقة بين أهل المدينة. وفي هذا درس مهم: بناء المجتمع يبدأ بالعبادة والأخوة والتنظيم قبل القوة.

المرحلة الرابعة: المواجهات والدفاع. وقعت في المدينة غزوات كبرى في سياق الدفاع عن المجتمع الناشئ، منها غزوة بدر في السنة الثانية من الهجرة في رمضان، وغزوة أحد في السنة الثالثة، وغزوة الخندق أو الأحزاب في السنة الخامسة. وفي هذه الأحداث دروس في التخطيط والشورى وتحمل المسؤولية والتعلم من الخطأ. فقد أخذ المسلمون برأي حفر الخندق مثلاً، واعتمد النبي ﷺ على المشورة. وتعلموا من أحد أن مخالفة التعليمات قد تؤدي إلى خسارة، لكن هذه الخسارة لم تهدم المجتمع بل صقلته.

المرحلة الخامسة: صلح الحديبية وفتح مكة. في السنة السادسة للهجرة خرج النبي ﷺ ومعه أصحابه إلى العمرة فمنعتهم قريش، ووقع الصلح المعروف بصلح الحديبية. ورأى بعض الصحابة في شروطه ظاهراً صعباً، لكن الله سماه فتحاً مبيناً كما في سورة الفتح. وفي هذه الهدنة انتشرت الدعوة وكثر الداخلون في الإسلام. ثم في السنة الثامنة من الهجرة جاء فتح مكة، ودخلها النبي ﷺ متواضعاً وعفا عن أهلها بعد أن أخرجوه منها. وهذا درس عظيم في العفو والقيادة الرحيمة.

المرحلة السادسة: حجة الوداع والوفاة. حجّ النبي ﷺ في السنة العاشرة للهجرة، وخطب خطبة الوداع التي أوصى فيها بحفظ الدماء والأموال والأعراض وبحقوق النساء والعدل بين الناس. وتوفي ﷺ في المدينة في السنة الحادية عشرة للهجرة في شهر ربيع الأول، بعد أن بلّغ الرسالة وأدى الأمانة. وبعد وفاته قام أبو بكر الصديق رضي الله عنه بأمر الأمة وهو أول الخلفاء الراشدين.

ولكي نستفيد من هذه المراحل في حياتنا نحتاج إلى ثلاثة أمور. الأول أن نربط كل حدث بالقيمة التي يعلمها: الصدق في ما قبل البعثة، والصبر في مكة، والتنظيم في المدينة، والعفو في الفتح. الثاني أن نفرق بين الثابت الصحيح من الأخبار وما اختلف فيه المؤرخون، وأن نعود إلى المصادر الموثوقة بدلاً من الاعتماد على الروايات المتداولة بلا سند. الثالث أن نطبق المعاني على واقعنا بحكمة، دون أن نجعل الأحداث التاريخية مبرراً لأحكام بلا فهم.

ويمكن للأسرة أن تقرأ مرحلة واحدة كل أسبوع، ثم تناقش سؤالاً: ما الموقف الذي أعجبنا؟ وكيف نطبق خلقه في بيتنا؟ فهذا يجعل السيرة منهج حياة لا مجرد معلومات. وللتوسع يُنصح بالرجوع إلى كتب السيرة المعتمدة وشروحها، وسؤال أهل العلم عند الإشكال، فهذا المقال عرض موجز وليس بديلاً عن الدراسة الموسعة.`,
  }),
  longformArticle({
    id: "longform-wudu-guide",
    title_ar: "الوضوء: خطواته وسننه ونواقضه بأسلوب مبسط",
    title_en: "Wudu: Steps, Sunnahs, and What Breaks It, Explained Simply",
    slug: "wudu-steps-sunnahs-and-what-breaks-it",
    summary_ar: "شرح مبسط للوضوء كما جاء في سورة المائدة: فروضه وسننه وترتيبه وأخطاء شائعة فيه، مع بيان عام لما ينقضه واختلاف أهل العلم في بعض الفروع.",
    summary_en: "A simple explanation of wudu from Surat Al-Ma'idah: obligations, sunnahs, order, common mistakes, and a general view of what breaks it.",
    author: "فريق التحرير في ذِكر",
    tags: ["الوضوء", "الطهارة", "الصلاة", "الفقه"],
    category_id: "fiqh",
    metadata: {
      references: [
        { url: "https://quran.com/5/6", title_ar: "القرآن الكريم: المائدة 6 — آية الوضوء", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/bukhari:135", title_ar: "صحيح البخاري، حديث 135: لا تقبل صلاة من أحدث حتى يتوضأ", source_type: "السنة النبوية" },
        { url: "https://quran.com/2/222", title_ar: "القرآن الكريم: البقرة 222 — إن الله يحب التوابين ويحب المتطهرين", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `الطهارة شرط لصحة الصلاة، والوضوء هو الطهارة الصغرى التي يؤديها المسلم قبل الصلاة وقراءة المصحف في كثير من الأحوال. وقد جاءت آية الوضوء في سورة المائدة فقال الله تعالى: يا أيها الذين آمنوا إذا قمتم إلى الصلاة فاغسلوا وجوهكم وأيديكم إلى المرافق وامسحوا برؤوسكم وأرجلكم إلى الكعبين. وفي هذه الآية الفروض الأساسية للوضوء، وهي غسل الوجه، وغسل اليدين إلى المرفقين، ومسح الرأس، وغسل الرجلين إلى الكعبين. وروى البخاري ومسلم أن النبي ﷺ قال إن الله لا يقبل صلاة من أحدث حتى يتوضأ، فيعلمنا أن الطهارة شرط لا غنى عنه.

والوضوء ليس مجرد نظافة جسدية، بل عبادة يستحضر فيها المسلم النية، ويتهيأ للقاء ربه. وقد قال الله تعالى في سورة البقرة إنه يحب التوابين ويحب المتطهرين. فالطهارة الظاهرة معها طهارة القلب من الغفلة، ولهذا يستحب أن يبدأ الوضوء بالتسمية وأن يختمه بالذكر المأثور.

كيف يتوضأ المسلم؟ نبين الخطوات على الصفة المشهورة. ينوي الوضوء في قلبه، فالنية محلها القلب ولا يلزم النطق بها. ثم يسمي الله فيقول بسم الله. ثم يغسل كفيه ثلاث مرات. ثم يتمضمض ويستنشق ويستنثر، وهذه من السنن عند كثير من العلماء، وعند بعضهم من الواجبات. ثم يغسل وجهه من منبت شعر الرأس المعتاد إلى الذقن، ومن الأذن إلى الأذن. ثم يغسل يديه إلى المرفقين، مبتدئاً باليمنى. ثم يمسح رأسه بيديه مبتلتين مرة واحدة، ويدخل في ذلك مسح الأذنين عند الجمهور. ثم يغسل رجليه إلى الكعبين، مبتدئاً باليمنى. ويتابع غسل الأعضاء ثلاثاً ثلاثاً في الغسل، ويجزئ مرة واحدة إن عمّ الماء العضو، وقد ورد في السنة التوضؤ مرة ومرتين وثلاثاً.

ويحرص المتوضئ على الترتيب والموالاة، أي ألا يطول الفصل بين الأعضاء حتى يجف الذي قبله، فهذا مما اختلف فيه الفقهاء في درجة الوجوب لكنه الأحوط والأتم. ويحسن أن يوصل الماء إلى كل جزء من العضو، فلا يترك قطعة جافة بسبب خاتم ضيق أو مادة تمنع وصول الماء كالطلاء السميك. وإذا كان في اليد خاتم متحرك فليحركه لضمان وصول الماء.

أما سنن الوضوء فمنها السواك، والتسمية، وتكرار الغسل ثلاثاً، وتخليل اللحية الكثيفة وبين الأصابع، والبدء باليمين، والدعاء بعد الفراغ. والإسراف في الماء منهي عنه حتى لو كان المتوضئ على نهر جارٍ، فالاعتدال خلق عام في العبادات. وقد يظن بعض الناس أن كثرة الماء أدعى لصحة الوضوء، والصواب أن القليل الكافي أولى مع العناية بإيصاله إلى الأعضاء.

وما الذي ينقض الوضوء؟ يتفق الفقهاء على أن الخارج من السبيلين من بول أو غائط أو ريح ينقض الوضوء، وأن زوال العقل بنوم عميق أو إغماء أو جنون ينقضه كذلك. ويختلفون في بعض الحالات، مثل لمس المرأة، وأكل لحم الإبل، ومس الفرج، والقيء والدم الخارج من غير السبيلين، فلكل مذهب أدلته. ولذلك ينبغي لمن وقعت له حالة من هذه الحالات أن يسأل عالم بلده الذي يتبع مذهبه، أو يتبع ما استقر عليه أهل بلده. والخروج من الخلاف أحياناً أحوط، لكن لا ينبغي أن يوقع المسلم نفسه في وسوسة.

ومن الأخطاء الشائعة الوسوسة في الوضوء، فيعيد بعض الناس غسل الأعضاء مرات كثيرة أو يشك في خروج الحدث بعد أن تيقن الطهارة. والقاعدة المعروفة عند أهل العلم أن اليقين لا يزول بالشك، فمن كان على طهارة وشك هل أحدث، بقي على طهارته. وفي الحديث المشهور أن الرجل يشكو أنه يخيل إليه في الصلاة أنه يجد الشيء، فقال النبي ﷺ لا ينصرف حتى يسمع صوتاً أو يجد ريحاً. وإذا تحولت الوسوسة إلى عذاب يومي فالأفضل أن يستشير عالماً وأن يستعين بطبيب إن كانت مبالغة قهرية.

وللمبتدئين والأطفال طريقة تدريب مناسبة. يمكن للأسرة أن تعلّم الصغار الوضوء بالتدريج، فتبدأ بالتسمية وغسل الكفين، ثم تضيف الخطوات تباعاً. ويحسن أن يتوضأ الأب أو الأم أمام الطفل ببطء، ويطلب منه أن يعيد الخطوات. ومن الأفضل ربطها بقصة قصيرة أو أنشودة تسهل الحفظ. ويشجع الطفل على الحفاظ على الماء ولا يعاب عليه الخطأ بل يصحح بلطف.

وهناك أحكام أخرى متعلقة بالوضوء، كالمسح على الخفين، والتيمم عند فقد الماء أو العجز عن استعماله، والوضوء لأصحاب الأعذار كمن به سلس بول. ولا يتسع هذا المقال لتفاصيلها، لأن شروطها ومددها تحتاج إلى بيان دقيق من كتب الفقه أو مفتٍ معتمد. وإذا كنت مسافراً أو مريضاً أو تعمل في بيئة صعبة فاسأل عن حالتك بالتحديد.

وفي الخلاصة، الوضوء عبادة يسيرة في أدائها عظيمة في أثرها: يجدد النشاط، ويحضّر القلب، ويعلّم النظام. وينبغي أن يتعلمه كل مسلم تعلماً صحيحاً من مصدر موثوق، وألا يكتفي بتقليد ما رآه عند الناس. وهذا المقال تعريف عام ولا يغني عن التعلم المباشر على يد معلم أو دراسة كتاب فقه معتمد، والأحكام الفردية يُسأل عنها أهل العلم.`,
  }),
  longformArticle({
    id: "longform-prayer-beginner",
    title_ar: "كيف أصلي؟ دليل المبتدئ إلى خطوات الصلاة وأركانها",
    title_en: "How Do I Pray? A Beginner's Guide to the Steps and Pillars of Salah",
    slug: "how-to-pray-beginner-guide",
    summary_ar: "شرح هادئ لصلاة المسلم خطوة بخطوة: الطهارة والنية والقيام والركوع والسجود والتشهد، مع تنبيهات للمبتدئ وأخطاء شائعة.",
    summary_en: "A calm step-by-step explanation of the Muslim prayer for beginners with common mistakes.",
    author: "فريق التحرير في ذِكر",
    tags: ["الصلاة", "المبتدئين", "الأركان", "الفقه"],
    category_id: "fiqh",
    metadata: {
      references: [
        { url: "https://quran.com/4/103", title_ar: "القرآن الكريم: النساء 103 — إن الصلاة كانت على المؤمنين كتابا موقوتا", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/bukhari:631", title_ar: "صحيح البخاري، حديث 631: صلوا كما رأيتموني أصلي", source_type: "السنة النبوية" },
        { url: "https://sunnah.com/bukhari:757", title_ar: "صحيح البخاري، حديث 757: حديث المسيء صلاته", source_type: "السنة النبوية" },
      ],
    },
    content_ar: `الصلاة عماد الدين وأعظم العبادات البدنية، وقد فرضها الله على المسلمين خمس مرات في اليوم والليلة. وقال الله تعالى في سورة النساء إن الصلاة كانت على المؤمنين كتاباً موقوتاً، أي مفروضة في أوقات محددة. وللمبتدئ الذي يريد أن يتعلم الصلاة قد تبدو الخطوات كثيرة، لكنها مع التكرار تصبح سهلة. وقد قال النبي ﷺ كما في صحيح البخاري: صلوا كما رأيتموني أصلي، وهذا يعني أن الأصل هو التعلم من الصفة المنقولة عنه لا من الاجتهاد الشخصي. وأفضل طريق أن يتعلم الإنسان بالمشاهدة والتدريب مع معلم أو قريب موثوق، وأن يستعين بكتاب أو مقطع من مصدر معتمد.

أولاً: الاستعداد. يتأكد المسلم من دخول الوقت، فالصلاة المفروضة لها أوقاتها. ويتطهر بالوضوء، ويلبس ثياباً نظيفة ساترة، ويتجه إلى القبلة نحو الكعبة المشرفة. وفي الأماكن التي لا يعرف فيها القبلة يمكن الاستعانة بوسائل موثوقة أو سؤال أهل المكان، وإذا اجتهد وأخطأ فصلاته صحيحة عند جمهور العلماء.

ثانياً: النية وتكبيرة الإحرام. ينوي المصلي في قلبه الصلاة التي يريدها، ولا يلزم التلفظ بالنية. ثم يرفع يديه ويقول الله أكبر، فتبدأ الصلاة، وتحرم عليه الأعمال الخارجة عنها كالكلام والأكل. ويضع يديه على صدره أو بحسب ما يتبعه من مذهب.

ثالثاً: القراءة في القيام. يستفتح بدعاء الاستفتاح وهو سنة، ثم يستعيذ ويبسمل ويقرأ سورة الفاتحة، وقراءتها ركن عند جمهور العلماء في كل ركعة. ثم يقرأ ما تيسر من القرآن في الركعتين الأوليين بعد الفاتحة. ومن لا يحفظ الفاتحة كاملة فليتعلمها أولاً، وفي الحديث ما يدل على أن من لم يستطع حفظها يأتي بما يستطيع من الذكر حتى يتعلم. ولا ينبغي أن يستحي من تعلمها في أي عمر.

رابعاً: الركوع. يكبر المصلي ويركع منحنياً حتى تستوي ظهره مع رأسه، ويضع يديه على ركبتيه، ويقول سبحان ربي العظيم، والأفضل أن يكرر الذكر. وفي الركوع طمأنينة، أي أن يهدأ فيه قليلاً قبل أن يرفع. ثم يرفع قائلاً سمع الله لمن حمده، فإذا استوى قائماً قال ربنا ولك الحمد.

خامساً: السجود. يكبر ويسجد على سبعة أعضاء: الجبهة مع الأنف، واليدين، والركبتين، وأطراف القدمين. ويقول سبحان ربي الأعلى. وهو أقرب ما يكون العبد من ربه، فيُكثر فيه الدعاء. ثم يجلس بين السجدتين ويقول رب اغفر لي، ثم يسجد مرة ثانية. وهذه الهيئة تتكرر في كل ركعة، ويقوم بعدها للركعة التالية.

سادساً: التشهد والتسليم. في نهاية الركعتين وفي آخر الصلاة يجلس المصلي للتشهد، ويقرأ التحيات والصلاة على النبي ﷺ. وفي آخر الصلاة يسلم عن يمينه ثم عن يساره قائلاً السلام عليكم ورحمة الله. وبذلك تنتهي الصلاة. وتختلف عدد الركعات بحسب الصلاة: الفجر ركعتان، والظهر أربع، والعصر أربع، والمغرب ثلاث، والعشاء أربع.

ومن أهم ما يوصى به المبتدئ الطمأنينة. فقد روى البخاري ومسلم أن رجلاً صلى صلاة سريعة فأمره النبي ﷺ أن يعيدها ثلاث مرات، ثم علمه أن يطمئن في كل ركن. فالسرعة الزائدة آفة تفسد خشوع الصلاة وقد تفسد صحتها إن ترك الطمأنينة. فليأخذ الإنسان وقته ويؤدي كل ركن بهدوء.

ومن الأخطاء الشائعة التي ينبه عليها المعلمون: الالتفات الكثير، وكثرة الحركة، ومسابقة الإمام في الجماعة، والتأخر عن الصلاة حتى يخرج وقتها، وعدم تعلم معاني ما يقال. وإذا نسي المصلي ركعة أو زاد فيها، فهناك سجود السهو، وله أحكام تحتاج إلى تعلم. وكذلك صلاة المريض والمسافر لها تخفيفات، فمن لا يستطيع القيام يصلي جالساً، ومن لا يستطيع الجلوس يصلي مضطجعاً، والمسافر يقصر الصلاة الرباعية بشروطها.

وللمبتدئ نصائح عملية: ابدأ بالصلوات الخمس كما هي ولو بصورة بسيطة، ثم حسّن الأداء بالتدريج. تعلم الفاتحة وقصار السور، وتعلم الأذكار في الركوع والسجود. اختر مكاناً هادئاً، وخصص وقتاً ثابتاً. ولا تيأس إذا أخطأت، فالله يحب من يتعلم ويجتهد. ويمكنك أن تصلي مع أسرتك أو صديق يساعدك. وإذا واجهتك مسألة فقهية فاسأل أهل العلم في بلدك.

وخلاصة القول أن الصلاة تتعلم بالصبر والتكرار، وأن مقصودها أعلى من مجرد حركات: هي اتصال بالله وهدوء للقلب وتنظيم لليوم. وهذا المقال شرح عام مبسط، والأحكام التفصيلية واختلاف المذاهب فيها تؤخذ من كتب الفقه وأهل العلم المعتمدين.`,
  }),
  longformArticle({
    id: "longform-adhan-iqamah",
    title_ar: "الأذان والإقامة: معناهما وآدابهما وكيف نستجيب لهما",
    title_en: "The Adhan and Iqamah: Meaning, Etiquette, and How to Respond",
    slug: "adhan-and-iqamah-meaning-and-etiquette",
    summary_ar: "شرح معاني كلمات الأذان وتاريخه وآدابه، والفرق بين الأذان والإقامة، وكيف يستجيب المسلم عند سماعه، مع ذكر بلال بن رباح رضي الله عنه.",
    summary_en: "The meanings of the adhan, its history, etiquette, the difference from iqamah, and how to respond.",
    author: "فريق التحرير في ذِكر",
    tags: ["الأذان", "الإقامة", "الصلاة", "بلال بن رباح"],
    category_id: "fiqh",
    metadata: {
      references: [
        { url: "https://sunnah.com/bukhari:611", title_ar: "صحيح البخاري، حديث 611: إذا سمعتم النداء فقولوا مثل ما يقول المؤذن", source_type: "السنة النبوية" },
        { url: "https://sunnah.com/bukhari:604", title_ar: "صحيح البخاري، حديث 604: بدء الأذان", source_type: "السنة النبوية" },
        { url: "https://quran.com/62/9", title_ar: "القرآن الكريم: الجمعة 9 — إذا نودي للصلاة من يوم الجمعة", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `الأذان هو الإعلان الشرعي بدخول وقت الصلاة بألفاظ مخصوصة، وهو من أعظم شعائر الإسلام الظاهرة، يرتفع خمس مرات في اليوم من مساجد العالم. وقد ذكره الله في القرآن في سياق صلاة الجمعة فقال في سورة الجمعة: إذا نودي للصلاة من يوم الجمعة فاسعوا إلى ذكر الله. ويعرف المسلمون أن صوت الأذان يذكّر بالله ويوحّد الأوقات ويجمع الناس إلى الصلاة.

كيف بدأ الأذان؟ بعد الهجرة إلى المدينة تشاور المسلمون في وسيلة تنادي الناس إلى الصلاة، فاقترح بعضهم بوقاً أو ناقوساً، فلم يستحسن ذلك. ثم جاءت الرؤيا الصادقة لعبد الله بن زيد رضي الله عنه في صيغة الأذان، فأقرها النبي ﷺ، وأمره أن يلقيها على بلال لأنه أندى صوتاً. وقد جاءت قصة بدء الأذان في الصحيحين وكتب السنن. وصار بلال بن رباح رضي الله عنه أول مؤذن في الإسلام، وهو من السابقين الذين صبروا على الأذى في مكة، فاستحق مكانة عظيمة في التاريخ.

معاني كلمات الأذان عظيمة. الله أكبر تفتتح بها الصيغة، وتعني أن الله أكبر من كل شيء، فيُقدم أمره على كل شغل. وأشهد أن لا إله إلا الله تعلن التوحيد. وأشهد أن محمداً رسول الله تقرّ بالرسالة. وحي على الصلاة وحي على الفلاح دعوة إلى الصلاة وإلى الفلاح، أي النجاح في الدنيا والآخرة. وفي أذان الفجر تزاد جملة الصلاة خير من النوم تذكيراً لمن غلبه النوم. ويُختتم بالتكبير والتهليل. وفي هذه المعاني دعوة إلى ترتيب الحياة على أساس العبودية لله.

والإقامة هي الإعلام بالقيام إلى الصلاة، وتؤدى قبل بدء الصلاة مباشرة، وتشبه الأذان في ألفاظها مع زيادة قد قامت الصلاة. وتختلف عن الأذان في أن الأذان إعلام بدخول الوقت لجميع الناس، والإقامة إعلام للحاضرين بأن الجماعة ستبدأ. وهناك فروق بين المذاهب في بعض ألفاظ الأذان والإقامة كالترجيع وتكرار الجمل، وكلها ثابتة عن النبي ﷺ فيما نقل أصحاب المذاهب، فلا ينبغي الإنكار بين المسلمين في هذه المسائل.

كيف يستجيب المسلم للأذان؟ روى البخاري ومسلم أن النبي ﷺ قال إذا سمعتم النداء فقولوا مثل ما يقول المؤذن. فيردد السامع الألفاظ بعد المؤذن، إلا عند حي على الصلاة وحي على الفلاح فيقول لا حول ولا قوة إلا بالله. وبعد الفراغ يصلي على النبي ﷺ ويدعو بالدعاء المأثور بعد الأذان. وقد ورد أن الدعاء بين الأذان والإقامة لا يرد، فيحسن اغتنام هذا الوقت. ويستحب للسامع أن يترك ما هو فيه من كلام أو انشغال ليستمع إلى الأذان وهو ما تيسر.

ومن آداب المؤذن أن يكون عدلاً أميناً على الأوقات، حسن الصوت، متوضئاً بإذن الله، مستقبلاً القبلة، يؤذن بخشوع دون تلحين يخرج الألفاظ عن حقيقتها. ويحرص على ألا يرفع صوته بما يؤذي أو يزعج، فالمقصود الإعلام لا الإيذاء. وفي زمننا هذا تستخدم مكبرات الصوت، وينبغي أن تُضبط بحيث لا تتحول إلى مصدر إزعاج للمرضى والنائمين.

وماذا عن الأذان في التطبيقات والهواتف؟ كثير من الناس يعتمدون على تطبيقات تذكير بمواقيت الصلاة، وهي وسيلة مفيدة، لكنها لا تغني عن معرفة الوقت الشرعي ولا عن الذهاب إلى المسجد لمن يستطيع. ويختلف حساب المواقيت بحسب المنطقة وطريقة الحساب، فينبغي الاعتماد على جهة موثوقة في بلدك. وإذا ارتفع الأذان وأنت تعمل فاترك لحظة لسماعه وترديده إن أمكن، ثم قم إلى الصلاة.

ويمكن للأسرة أن تجعل من الأذان فرصة للتعليم. عند كل أذان يردد الأب أو الأم مع الأطفال بصوت خافت، ثم يشرحون معنى كلمة واحدة كل يوم. وبعد أسبوعين يكون الطفل قد فهم معظم الكلمات. وهذه الطريقة تجعل الأذان تذكيراً يومياً ليس مجرد صوت في الخلفية.

وخلاصة الأمر أن الأذان نداء من الله على لسان عباده إلى الخير. وتعلم معانيه وردّه بأدب يزيد التعلق بالصلاة. وينبغي أن يتعلم المسلم أحكام الأذان والإقامة الأساسية، وأن يحترم تنوع الأساليب الصحيحة بين المذاهب. والمسائل التفصيلية، كالأذان للصلوات الفائتة وللمنفرد وفي السفر، يُسأل عنها أهل العلم.`,
  }),
  longformArticle({
    id: "longform-hajj-umrah-guide",
    title_ar: "الحج والعمرة: خطوات مبسطة وأخطاء شائعة للمبتدئ",
    title_en: "Hajj and Umrah: Simple Steps and Common Mistakes for Beginners",
    slug: "hajj-and-umrah-beginner-guide",
    summary_ar: "عرض مبسط لمناسك العمرة والحج: الإحرام والطواف والسعي والوقوف بعرفة ومزدلفة ومنى، مع الاستعداد وأخطاء شائعة، وتنبيه إلى الرجوع لأهل العلم.",
    summary_en: "A simple overview of the rites of Umrah and Hajj with preparation and common mistakes.",
    author: "فريق التحرير في ذِكر",
    tags: ["الحج", "العمرة", "المناسك", "الفقه"],
    category_id: "fiqh",
    metadata: {
      references: [
        { url: "https://quran.com/3/97", title_ar: "القرآن الكريم: آل عمران 97 — ولله على الناس حج البيت", source_type: "القرآن الكريم" },
        { url: "https://quran.com/22/27", title_ar: "القرآن الكريم: الحج 27 — وأذن في الناس بالحج", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/197", title_ar: "القرآن الكريم: البقرة 197 — الحج أشهر معلومات", source_type: "القرآن الكريم" },
      ],
    },
    content_en: `The pilgrimage is one of the pillars of Islam on whoever is able to make the journey:

> And [due] to Allāh from the people is a pilgrimage to the House - for whoever is able to find thereto a way.
> — Quran 3:97, Sahih International

The lesser pilgrimage, the umrah, is a visit to the sacred House with particular acts, and it is valid at any time of the year according to the majority. Both are journeys of worship that need learning before travel, because many of the mistakes that happen come from ignorance of the rites. What follows is a plain introduction; the details are taken from the recognised books of rites and from people of knowledge and trusted guides.

### First: preparing before you travel

Ability includes physical ability, financial ability and safety of the road. Part of the preparation is that a person repent of wrongs, return what he has taken unjustly, and settle his debts or leave instructions about them; that he take his parents' permission where that is proper; that he learn the rites; and that he see to his health. It is good to choose upright companions and to carry the medicines and papers he needs.

God says in Surat al-Baqarah:

> Ḥajj is [during] well-known months, so whoever has made ḥajj obligatory upon himself therein [by entering the state of iḥrām], there is [to be for him] no sexual relations and no disobedience and no disputing during ḥajj.
> — Quran 2:197, Sahih International

These are manners of the self, not paperwork, and they are among the most important preparation.

### Second: the umrah

The one performing umrah does its steps like this. He enters the state of consecration at the appointed boundary he passes, having washed and put perfume on his body before consecration and put on the garments of consecration, which for men are a lower and an upper cloth, and for women a covering garment without a face veil or gloves. Then he intends the umrah and says the talbiyah: "Labbayk Allahumma labbayk." Then he enters the sacred mosque and circles the Kaaba seven times, beginning at the black stone and ending there, with the Kaaba on his left. Then he prays two units of prayer behind the station of Ibrahim if he can. Then he walks between Safa and Marwa seven times, beginning at Safa and ending at Marwa. Then he shaves his head or shortens the hair, and the woman cuts a fingertip's length. With that the umrah is complete.

### Third: the hajj

The hajj has known days in the month of Dhul-Hijjah, and there are three recognised forms: tamattu, which is to perform umrah in the months of hajj, come out of consecration, and then enter consecration for the hajj; qiran; and ifrad. A person asks people of knowledge which suits his case.

On the eighth of Dhul-Hijjah, the day of tarwiyah, the pilgrim enters consecration and goes to Mina and stays there. On the ninth he goes to Arafah, and standing at Arafah is the greatest pillar of the hajj: it has come in the hadith that the hajj is Arafah. There he supplicates, seeks forgiveness, and increases in the talbiyah and in remembrance until sunset. Then he moves to Muzdalifah, spends the night there, and joins the Maghrib and Isha prayers. At dawn on the tenth he stands a while at the sacred site, then sets off for Mina.

### Fourth: the day of the Eid and after it

On the tenth of Dhul-Hijjah the pilgrim throws seven pebbles at the stone of Aqabah, then slaughters a sacrifice if he is performing tamattu or qiran, then shaves or shortens, and comes out of the first state of consecration. Then he goes to Mecca and performs the circling of the visit, and walks between Safa and Marwa if he is performing tamattu. Then he returns to Mina and spends the nights of the days of tashriq there, throwing the three stones each day in order. On leaving Mecca he performs the farewell circling. The rulings on order and on the concessions differ with circumstances, and there is ease for pilgrims in some matters, as people of knowledge have set out.

### Fifth: common mistakes

Among the mistakes are raising the voice and crowding hard in the circling and the throwing in a way that harms people, and the belief that touching the black stone or wiping oneself on the walls of the Kaaba is obligatory. Scholars have said that touching the stone or kissing it is a Sunnah when it is easy, and that it is not permitted to harm anyone by it.

Other mistakes: leaving off learning before the hajj, so that a person omits an obligation or does something forbidden without knowledge; relying on videos or posts that are not reliable for the details of the rites; being taken up with filming instead of worship; and excess in slogans and display.

### Sixth: the spirit of it

The hajj is not movements performed and nothing more. It is a declaration of the oneness of God in the talbiyah, a stripping away of the adornment of this world in the garment of consecration, and an equality of people before their Lord. In it there are lessons in patience, in endurance and in good conduct with people in a crowd. Whoever comes with that understanding has the deeper experience. A pilgrim should come back with his character and his dealings improved, not with a journey whose effects end when he returns.

### Seventh: practical advice

See to health insurance and your medical information. Choose a reliable, licensed operator. Begin now with praying at their times, so that it is not hard for you in a crowd. Put your finances in order and carry a sensible amount that does not tempt you into waste. Do not underestimate training yourself to walk long distances. And whoever is not able to go should not grieve, because for a Muslim the doors of good work are many.

### In short

The hajj and the umrah are a great worship in which ease comes to whoever takes the trouble to learn and is gentle with people. This article is a general introduction, and every pilgrim should go back to a recognised book of rites and a trusted guide, and ask about his own case of illness, pregnancy or particular travel.

### References

- Quran 3:97 and 2:197, Sahih International, through the Quran.com API.
- Jami at-Tirmidhi 889, "the Hajj is Arafah": sunnah.com/tirmidhi:889

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar; the rites should be learned from people of knowledge and a recognised book of rites.`,
    content_ar: `الحج ركن من أركان الإسلام على من استطاع إليه سبيلاً، قال الله تعالى في سورة آل عمران: ولله على الناس حج البيت من استطاع إليه سبيلا. والعمرة زيارة للبيت الحرام بأعمال مخصوصة وتصح في أي وقت من العام عند الجمهور. وكلاهما رحلة عبادة تحتاج إلى تعلم قبل السفر، لأن كثيراً من الأخطاء تقع بسبب الجهل بالمناسك. وهذا المقال تعريف مبسط، والتفاصيل تؤخذ من كتب المناسك المعتمدة ومن أهل العلم والمرشدين الموثوقين.

أولاً: الاستعداد قبل السفر. تشمل الاستطاعة القدرة البدنية والمالية وأمن الطريق. ومن الاستعداد أن يتوب الإنسان من المعاصي ويرد المظالم ويقضي ديونه أو يوصي بها، وأن يستأذن والديه كما يحسن، وأن يتعلم المناسك، وأن يجهز نفسه صحياً. ويحسن أن يختار رفقة صالحة ويحمل ما يلزم من أدوية وأوراق. وقد قال الله في سورة البقرة إن الحج في أشهر معلومات، وبين أن الحاج يجتنب الرفث والفسوق والجدال، فهذه آداب نفسية مهمة.

ثانياً: العمرة. ويؤدي المعتمر خطواتها هكذا. يحرم من الميقات الذي يمر به، فيغتسل ويتطيب في بدنه قبل الإحرام ويلبس لباس الإحرام، وهو إزار ورداء للرجال، ولباس ساتر للمرأة من غير نقاب ولا قفازين، ثم ينوي العمرة ويلبي: لبيك اللهم لبيك. ثم يدخل المسجد الحرام ويطوف بالكعبة سبعة أشواط، يبدأ من الحجر الأسود وينتهي عنده، والكعبة عن يساره. ثم يصلي ركعتين خلف مقام إبراهيم إن تيسر. ثم يسعى بين الصفا والمروة سبعة أشواط، يبدأ بالصفا وينتهي بالمروة. ثم يحلق رأسه أو يقصره، والمرأة تقص من شعرها قدر أنملة. وبذلك تتم العمرة.

ثالثاً: الحج. للحج أيام معلومة في شهر ذي الحجة. وللحاج ثلاث صور معروفة: التمتع، وهو أن يعتمر في أشهر الحج ثم يتحلل ثم يحرم بالحج، والقران، والإفراد. ويسأل الإنسان أهل العلم عن الأنسب لحاله. في اليوم الثامن من ذي الحجة وهو يوم التروية يحرم الحاج ويتوجه إلى منى، ويبقى فيها. وفي التاسع يتوجه إلى عرفة، والوقوف بعرفة ركن الحج الأعظم، وقد جاء في الحديث أن الحج عرفة. فيدعو الله ويستغفر ويكثر من التلبية والذكر حتى الغروب. ثم يدفع إلى مزدلفة فيبيت فيها ويجمع المغرب والعشاء. وفجر العاشر يقف قليلاً عند المشعر الحرام ثم ينطلق إلى منى.

رابعاً: يوم العيد وما بعده. في العاشر من ذي الحجة يرمي الحاج جمرة العقبة بسبع حصيات، ثم ينحر هدياً إن كان متمتعاً أو قارناً، ثم يحلق أو يقصر، ويتحلل التحلل الأول. ثم يتوجه إلى مكة فيطوف طواف الإفاضة ويسعى إن كان متمتعاً. ثم يرجع إلى منى فيبيت فيها أيام التشريق ويرمي الجمرات الثلاث في كل يوم بحسب الترتيب. وعند الرجوع من مكة يطوف طواف الوداع. وتتفاوت الأحكام في الترتيب والرخص بحسب الأحوال، فللحجاج تيسير في بعض المسائل كما بين أهل العلم.

خامساً: الأخطاء الشائعة. من الأخطاء رفع الصوت والتزاحم الشديد في الطواف والرمي بما يؤذي الناس، والاعتقاد بأن لمس الحجر الأسود أو التمسح بجدران الكعبة واجب. وقد قال العلماء إن لمس الحجر أو تقبيله سنة عند التيسر ولا يجوز أن يؤذي به أحداً. ومن الأخطاء ترك التعلم قبل الحج فيقع في ترك واجب أو فعل محظور من غير علم، والاعتماد على مقاطع أو منشورات غير موثوقة في تفاصيل المناسك، والانشغال بالتصوير عن العبادة، والمبالغة في الشعارات والمظاهر.

سادساً: روح الحج. ليس الحج حركات تؤدى فقط، بل هو إعلان التوحيد بالتلبية، وتجرد من زينة الدنيا بلباس الإحرام، ومساواة بين الناس أمام ربهم. وفي الحج دروس في الصبر والتحمل وحسن الخلق مع الناس في الزحام. فمن جاء بهذا الفهم كانت تجربته أعمق. وينبغي أن يعود الحاج وقد حسّن أخلاقه ومعاملاته لا أن يكون سفره حدثاً تنتهي آثاره بعودته.

سابعاً: نصائح عملية. احرص على التأمين الصحي والمعلومات الطبية. اختر حملة موثوقة مرخصة. ابدأ بالصلاة في أوقاتها حتى لا تصعب عليك في الزحام. ورتب أمورك المالية، واحمل مبلغاً مناسباً لا يغريك بالتبذير. ولا تستهن بالتدرب على المشي لمسافات طويلة. ومن لم يتيسر له الحج فلا ينبغي أن يغتم، فللمسلم في الأعمال الصالحة أبواب كثيرة.

وخلاصة القول أن الحج والعمرة عبادة عظيمة يسهل فيها التيسير لمن اهتم بالتعلم ورفق بالناس. وهذا المقال مدخل عام، وكل حاج أو معتمر ينبغي أن يرجع إلى كتاب مناسك معتمد ومرشد ثقة، وأن يسأل عن حالته الخاصة من مرض أو حمل أو سفر خاص.`,
  }),
  longformArticle({
    id: "longform-names-of-allah",
    title_ar: "أسماء الله الحسنى: مدخل لفهم معانيها وأثرها في القلب",
    title_en: "The Beautiful Names of Allah: An Introduction to Their Meanings and Effect",
    slug: "beautiful-names-of-allah-introduction",
    summary_ar: "مدخل إلى أسماء الله الحسنى: ما هي، وكيف ندعو الله بها، ونماذج من معانيها كالرحمن والرحيم والغفور والسميع والبصير، وكيف نعيش بمقتضاها.",
    summary_en: "An introduction to the Beautiful Names of Allah, how to call upon Him by them, and examples of their meanings.",
    author: "فريق التحرير في ذِكر",
    tags: ["أسماء الله الحسنى", "العقيدة", "الدعاء", "التزكية"],
    category_id: "aqeedah",
    metadata: {
      references: [
        { url: "https://quran.com/7/180", title_ar: "القرآن الكريم: الأعراف 180 — ولله الأسماء الحسنى فادعوه بها", source_type: "القرآن الكريم" },
        { url: "https://quran.com/59/22", title_ar: "القرآن الكريم: الحشر 22-24 — هو الله الذي لا إله إلا هو", source_type: "القرآن الكريم" },
        { url: "https://sunnah.com/bukhari:2736", title_ar: "صحيح البخاري، حديث 2736: إن لله تسعة وتسعين اسما", source_type: "السنة النبوية" },
      ],
    },
    content_en: `God says in Surat al-Araf:

> And to Allāh belong the best names, so invoke Him by them.
> — Quran 7:180, Sahih International

In this verse there is a command to call on God by His beautiful names, which is to say that the one supplicating chooses the name that fits his need. Whoever asks for forgiveness says, "O Ghafur, forgive me." Whoever asks for provision says, "O Razzaq, provide for me." That teaches us that knowing the names is not theoretical culture. It is a key to supplication, to turning towards God, and to attachment to Him.

Al-Bukhari and Muslim report that the Prophet ﷺ said that God has ninety-nine names, and that whoever counts them will enter Paradise. Scholars have differed over how these names are fixed and identified: there is no list set out in the hadith naming them all, and the scholars gathered them from the Quran and the Sunnah by their own reasoning. Nor does the hadith mean that God's names are limited to that number, because God has other names He has kept to His own knowledge. The meaning of counting them, according to scholars, is to memorise the names, understand their meanings, act on what they require, and supplicate by them.

### Some names established in the Quran

The Most Merciful, the Especially Merciful: two names from mercy. The first is the one whose mercy is vast and reaches all creation; the second is the mercy reserved for the believers. Their effect on a person is that he hopes for God's mercy and does not despair of his sins, and that he is merciful to people.

The Forgiving: great in forgiveness, covering sins and passing over them. This name helps a person to repent after a sin and to pardon whoever has wronged him.

The Hearing, the Seeing: He hears every sound and sees everything. Whoever knows these two strives to watch his speech and his action, and at the same time is at rest in the knowledge that God hears his supplication and sees his patience.

The Knowing: the one whose knowledge surrounds everything, so that nothing is hidden from Him. This name brings humility and submission where we do not understand the wisdom, and sincerity in private.

The Provider: the one who provides for His servants. It teaches us to work through the means and to trust that provision is in God's hand, so that we do not fall into the forbidden for fear of poverty.

The Subtle: the one who is gentle with His servants and knows the finest details of things, which helps a person going through hardship to expect a way out from where he does not reckon.

The Wise: He places things where they belong, so we are content with what He has decreed even when its wisdom is hidden from us.

At the end of Surat al-Hashr there is a group of the beautiful names:

> He is Allāh, other than whom there is no deity, the Sovereign, the Pure, the Perfection, the Grantor of Security, the Overseer, the Exalted in Might, the Compeller, the Superior.
> — Quran 59:23, Sahih International

Reading them and reflecting on their meanings opens the door to understanding the greatness of God. Whoever wants to benefit should read these verses slowly and ask about what he does not understand in a reliable commentary.

### How do we live by the names?

First, by learning their meanings gradually: one name a week, for example, reading its explanation and reflecting on its effect. Second, by supplicating with them in the right places, saying in distress, "O Latif, be gentle with me," and after a sin, "O Ghafur, forgive me." Third, by trying to take on what is fitting for a servant from their meanings: we are merciful to people as we hope for God's mercy, and we pardon as we hope for His pardon, without claiming any of the attributes of lordship.

Fourth, by being on guard against the errors in this subject. Among the important ones is naming God with what He has not named Himself, because God's names are taken from the Book and the sound Sunnah and are not invented by opinion. Among them too is emptying the names of their meaning, or likening God to His creation. The right course is to affirm what God has affirmed for Himself while declaring Him far above any likeness to created things, as He says:

> There is nothing like unto Him, and He is the Hearing, the Seeing.
> — Quran 42:11, Sahih International

And among them is using the names in charms and in baseless beliefs: the names are called upon in a lawful supplication, not turned into amulets.

### For the family

A family can make learning the names an enjoyable activity: choose one name a day and explain it to the children with a short story, such as a child who lost his way and then called on God as Latif, or a conversation about provision in the light of the name Razzaq. The name of the week can be written on a board at home with its short meaning, and then family members can be asked how they saw its effect in their lives.

### In short

Knowing God through His names is among the greatest of sciences. It deepens faith, increases humility in worship, and opens for the heart the doors of hope, of fear and of love. Whoever wants to go further should study reliable books on the explanation of the beautiful names by recognised scholars, and ask people of knowledge about anything unclear.

### References

- Quran 7:180, 59:23 and 42:11, Sahih International, through the Quran.com API.
- Sahih al-Bukhari 2736 and Sahih Muslim 2677, the ninety-nine names: sunnah.com/bukhari:2736 and sunnah.com/muslim:2677

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar.`,
    content_ar: `يقول الله تعالى في سورة الأعراف: ولله الأسماء الحسنى فادعوه بها. وفي هذه الآية أمر بدعاء الله بأسمائه الحسنى، أي أن يختار الداعي من الأسماء ما يناسب حاجته. فمن طلب المغفرة قال يا غفور اغفر لي، ومن طلب الرزق قال يا رزاق ارزقني. وهذا يعلمنا أن معرفة الأسماء ليست ثقافة نظرية، بل هي مفتاح للدعاء والتوجه والتعلق بالله.

وقد روى البخاري ومسلم أن النبي ﷺ قال إن لله تسعة وتسعين اسماً، من أحصاها دخل الجنة. وقد اختلف العلماء في ضبط هذه الأسماء وتعيينها، فليس في الحديث قائمة منصوصة بها كلها، وإنما جمعها العلماء من القرآن والسنة باجتهاد. ولا يعني الحديث أن أسماء الله محصورة بهذا العدد، فلله أسماء أخرى استأثر بعلمها. ومعنى الإحصاء عند العلماء حفظ الأسماء وفهم معانيها والعمل بمقتضاها والدعاء بها.

لنأخذ بعض الأسماء الثابتة في القرآن لنتعرف على معانيها وأثرها. الرحمن الرحيم: اسمان من الرحمة، فالرحمن ذو الرحمة الواسعة التي تشمل الخلق كلهم، والرحيم ذو الرحمة الخاصة بالمؤمنين. وأثرهما في العبد أن يرجو رحمة الله ولا ييأس من ذنوبه، وأن يكون رحيماً بالناس. الغفور: كثير المغفرة، يستر الذنوب ويتجاوز عنها. ويعين هذا الاسم على التوبة بعد الذنب وعلى العفو عن من أساء إلينا. السميع البصير: يسمع كل صوت ويرى كل شيء، فمن عرفهما اجتهد في مراقبة قوله وفعله، وفي الوقت نفسه اطمأن إلى أن الله يسمع دعاءه ويرى صبره.

العليم: الذي أحاط علمه بكل شيء، فلا تخفى عليه خافية. ويثمر هذا الاسم التواضع والتسليم عند ما لا نفهم الحكمة، والإخلاص في السر. الرزاق: الذي يرزق عباده، فيعلمنا أن نسعى في الأسباب ونثق بأن الرزق بيد الله، فلا نقع في الحرام خوفاً من الفقر. اللطيف: الذي يلطف بعباده ويعلم دقائق الأمور، فيعين من يمر بضيق على أن يتوقع الفرج من حيث لا يحتسب. الحكيم: يضع الأمور في مواضعها، فنرضى بما قدّر وإن خفيت حكمته.

وقد جاءت في سورة الحشر في آخرها مجموعة من الأسماء الحسنى، منها الملك والقدوس والسلام والمؤمن والمهيمن والعزيز والجبار والمتكبر والخالق والبارئ والمصور. وقراءتها وتدبر معانيها تفتح الباب لفهم عظمة الله. وينصح من يريد الاستفادة أن يقرأ هذه الآيات بتأنٍ ويسأل عن معاني ما لا يفهمه في تفسير موثوق.

كيف نعيش بمقتضى الأسماء؟ أولاً بتعلم معانيها بالتدريج: اسم واحد كل أسبوع مثلاً، نقرأ تفسيره ونتأمل أثره. ثانياً بالدعاء بها في مواضعها، فنقول عند الكرب يا لطيف الطف بي، وعند الذنب يا غفور اغفر لي. ثالثاً بمحاولة التخلق بما يليق بالعبد من معانيها، فنرحم الناس كما نرجو رحمة الله، ونعفو كما نرجو عفوه، من غير أن ندعي صفات الربوبية. رابعاً بالحذر من الأخطاء في هذا الباب.

ومن الأخطاء المهمة: تسمية الله بما لم يسمّ به نفسه، فأسماء الله توقيفية، تؤخذ من الكتاب والسنة الصحيحة ولا تُخترع بالرأي. ومنها كذلك تعطيل معاني الأسماء أو تشبيه الله بخلقه، والصواب إثبات ما أثبته الله لنفسه مع تنزيهه عن مماثلة المخلوقين، كما قال تعالى ليس كمثله شيء وهو السميع البصير. ومنها استعمال الأسماء في الطلاسم والاعتقادات الباطلة التي لا أصل لها، فالأسماء تُدعى بها دعاء مشروعاً لا تُجعل تمائم.

وللأسرة أن تجعل تعلم الأسماء نشاطاً ممتعاً، فتختار اسماً كل يوم وتشرحه للأطفال بقصة قصيرة، مثل قصة طفل ضل طريقه ثم دعا الله يا لطيف، أو حديث عن الرزق في ضوء اسم الرزاق. ويمكن كتابة اسم الأسبوع على لوحة في البيت مع معناه المختصر، ثم يسأل أفراد الأسرة كيف رأوا أثره في حياتهم.

وفي ختام المقال: معرفة الله بأسمائه من أعظم العلوم، فهي تعمّق الإيمان وتزيد الخشوع وتفتح للقلب أبواب الرجاء والخوف والمحبة. وكل من يريد التوسع فليدرس كتباً موثوقة في شرح الأسماء الحسنى لعلماء معتبرين، وليسأل أهل العلم عند أي إشكال.`,
  }),
  longformArticle({
    id: "longform-yusuf-lessons",
    title_ar: "قصة يوسف عليه السلام: دروس في الصبر والعفة والعفو",
    title_en: "The Story of Yusuf: Lessons in Patience, Chastity, and Forgiveness",
    slug: "story-of-prophet-yusuf-lessons",
    summary_ar: "قراءة منظمة لقصة يوسف عليه السلام كما في سورة يوسف، مع الدروس العملية في الصبر على الابتلاء والعفة والأمانة والعفو عن من أساء.",
    summary_en: "A structured reading of the story of Yusuf from Surah Yusuf with practical lessons.",
    author: "فريق التحرير في ذِكر",
    tags: ["قصص الأنبياء", "يوسف", "الصبر", "العفو"],
    category_id: "history",
    metadata: {
      references: [
        { url: "https://quran.com/12/3", title_ar: "القرآن الكريم: يوسف 3 — أحسن القصص", source_type: "القرآن الكريم" },
        { url: "https://quran.com/12/90", title_ar: "القرآن الكريم: يوسف 90 — إنه من يتق ويصبر", source_type: "القرآن الكريم" },
        { url: "https://quran.com/12/92", title_ar: "القرآن الكريم: يوسف 92 — لا تثريب عليكم اليوم", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `تُسمى قصة يوسف عليه السلام في القرآن الكريم أحسن القصص، قال الله تعالى في سورة يوسف: نحن نقص عليك أحسن القصص بما أوحينا إليك هذا القرآن. وهي من القصص القليلة التي جاءت في سورة واحدة متصلة، فتعطي القارئ صورة كاملة لتطور الأحداث وتغير الأحوال. وهذا المقال يعرض أبرز محطات القصة، مع دروس عملية، ويحيل في التفاصيل إلى نص القرآن وكتب التفسير الموثوقة.

تبدأ القصة برؤيا رآها يوسف وهو صغير: أحد عشر كوكباً والشمس والقمر ساجدين له. فقال له أبوه يعقوب عليه السلام ألا يقصها على إخوته لئلا يكيدوا له. وفي ذلك درس في كتمان الأمر عند الحاجة، وفي حرص الوالد على أبنائه. ثم تحرك الحسد في قلوب إخوته، فاتفقوا على أن يلقوه في غيابة الجب، فأخذوه وأخبروا أباهم أن الذئب أكله. فبكى يعقوب وقال: فصبر جميل. وهذه أول إشارات الصبر الجميل، وهو الصبر الذي لا شكوى فيه إلا لله.

التقطت يوسف قافلة، ثم بيع في مصر، فاشتراه عزيز مصر وأوصى امرأته أن تكرم مثواه. ونشأ يوسف في بيت العزيز، وآتاه الله حكماً وعلماً. ثم جاء الابتلاء الثاني: امرأة العزيز راودته عن نفسه وغلّقت الأبواب، فقال معاذ الله إنه ربي أحسن مثواي. وفي هذا الموقف أعظم صور العفة، فقد خاف الله في السر وقدم أمانته لمن أحسن إليه. وقد جاءت الآيات تشير إلى أنه من عباد الله المخلصين. ثم دخل السجن بعد أن اتهم ظلماً، وبقي فيه سنوات، وهو في سجنه يدعو إلى التوحيد ويعبّر الرؤى بإحسان.

كان يوسف في السجن يعامل من حوله بالإحسان، فيعبّر لهم رؤاهم، ويحسن إليهم. ثم رأى الملك رؤيا عجز عن تفسيرها من حوله، فتذكر الساقي يوسف وطلب منه التفسير، فبيّن لهم أن سبع سنين من الخصب تتبعها سبع من الجدب، وأرشدهم إلى خطة اقتصادية واضحة بالتخزين. فأخرجه الملك وولاه خزائن الأرض، لأنه حفيظ عليم. وفي هذا درس في الكفاءة والأمانة: لم يطلب يوسف المنصب لهوى بل لما يحمله من علم وحفظ. وقد رفض أن يخرج من السجن حتى تثبت براءته، فاهتم بسمعته وحقوقه.

وفي النهاية جاء إخوته إلى مصر يطلبون الطعام، فعرفهم وهم له منكرون. وبعد حوادث متتابعة اجتمع بهم، فقالوا له: أإنك لأنت يوسف؟ فقال: أنا يوسف وهذا أخي، قد من الله علينا، إنه من يتق ويصبر فإن الله لا يضيع أجر المحسنين. ثم قال لهم: لا تثريب عليكم اليوم يغفر الله لكم وهو أرحم الراحمين. وهذا من أعظم مواقف العفو عند المقدرة. ثم جاء أبوه وأمه وإخوته، فخرّوا له سجداً، فكان هذا تأويل رؤياه القديمة، وقال يا أبت هذا تأويل رؤياي من قبل قد جعلها ربي حقاً.

ما أهم الدروس العملية؟ أولاً أن الابتلاء قد يكون طويلاً لكنه ليس نهاية الطريق، فالله ينقل عبده من الجب إلى السجن إلى التمكين بحكمة. ثانياً أن العفة حفظ للقلب والجوارح، وأن الاستعاذة بالله والهروب من أسباب الفتنة من أنفع الوسائل. ثالثاً أن الأمانة والإحسان إلى الناس في كل حال، حتى في السجن، تصنع لصاحبها أثراً. رابعاً أن العفو عند القدرة من أخلاق الأنبياء، وأن القلب الكبير لا يحمل ثأراً. خامساً أن التخطيط المبني على العلم والإدارة الحكيمة جزء من التوكل، فقد خزّن يوسف الطعام ولم يكتف بالدعاء.

ومن الدروس الأسرية أن للحسد والتفضيل بين الأبناء آثاراً مدمرة، وأن الأب الحكيم ينبه إلى ما يحفظ الأسرة. وأن يعقوب عليه السلام صبر على فقد ابنه سنين حتى ابيضت عيناه من الحزن، ومع ذلك لم يفقد رجاءه في الله، فقال لبنيه اذهبوا فتحسسوا من يوسف وأخيه ولا تيأسوا من روح الله. ففي ذلك أن الحزن الصادق لا ينافي الأمل.

وينبغي أن نقرأ القصة بحذر من ما أُضيف إليها في بعض الكتب القصصية من تفاصيل لا سند لها، فالقرآن يذكر الأحداث الأساسية والدروس، وما سكت عنه يبقى مسكوتاً عنه بلا حاجة إلى زيادات. ولذلك يحسن الاعتماد على التفاسير المعتمدة عند محاولة الفهم، ومراجعة المصادر الموثوقة للتفاصيل التاريخية. وتتناسب القصة مع جلسات القراءة الأسرية، فيقرأ الوالدان مقطعاً ثم يسألان الأطفال عن الموقف الذي أعجبهم.

وخلاصة القول أن قصة يوسف مدرسة متكاملة في الأخلاق والإيمان، تنقلنا من الابتلاء إلى التمكين ومن الألم إلى الصفح. ومن قرأها بتدبر وجد فيها ما يعينه على مواجهة الظلم والفتنة وتحمل الضغوط وحسن التعامل مع من أخطأ في حقه. والتوسع في معاني الآيات يُطلب من كتب التفسير الموثوقة وأهل العلم.`,
  }),
  longformArticle({
    id: "longform-ibrahim-lessons",
    title_ar: "قصة إبراهيم عليه السلام: التوحيد والثبات والتسليم لله",
    title_en: "The Story of Ibrahim: Tawhid, Steadfastness, and Submission to Allah",
    slug: "story-of-prophet-ibrahim-lessons",
    summary_ar: "عرض لأبرز محطات حياة إبراهيم عليه السلام كما وردت في القرآن: دعوته لقومه، والنار، وبناء الكعبة، وابتلاؤه بالذبح، مع الدروس العملية.",
    summary_en: "A look at key stations of Ibrahim's life in the Quran with practical lessons.",
    author: "فريق التحرير في ذِكر",
    tags: ["قصص الأنبياء", "إبراهيم", "التوحيد", "الكعبة"],
    category_id: "history",
    metadata: {
      references: [
        { url: "https://quran.com/21/68", title_ar: "القرآن الكريم: الأنبياء 68-70 — قلنا يا نار كوني بردا وسلاما", source_type: "القرآن الكريم" },
        { url: "https://quran.com/2/127", title_ar: "القرآن الكريم: البقرة 127 — وإذ يرفع إبراهيم القواعد من البيت", source_type: "القرآن الكريم" },
        { url: "https://quran.com/37/102", title_ar: "القرآن الكريم: الصافات 102-107 — الابتلاء بالذبح والفداء", source_type: "القرآن الكريم" },
      ],
    },
    content_ar: `إبراهيم عليه السلام من أولي العزم من الرسل، ويُلقب في القرآن بخليل الله، وهو أبو الأنبياء من بعده. وقد ورد ذكره في عدة سور، وارتبط اسمه بالتوحيد والثبات والتسليم. ويعظّمه المسلمون في الصلاة حين يقولون في التشهد كما صليت على إبراهيم. وهذا المقال يعرض أهم محطات حياته مما جاء في القرآن الكريم، مع دروس عملية، ويبتعد عن الروايات الضعيفة التي لا سند لها.

المحطة الأولى: الدعوة إلى التوحيد. نشأ إبراهيم في قوم يعبدون الأصنام، فدعا أباه وقومه بالحجة والحكمة، وسألهم عما يعبدون ولماذا لا يضرون ولا ينفعون. وقد جاء في سورة الأنعام حواره مع النظر في الكوكب والقمر والشمس ليبين أن ما يغيب لا يصلح أن يكون إلهاً. وفي هذا درس في الحوار العقلي الهادئ وفي الصبر على أهل الأهواء. وحين لم يستجب قومه، كسر أصنامهم وترك كبيرهم ليسألوه، فاعترفوا بعجز أصنامهم لكنهم أصروا على عنادهم.

المحطة الثانية: النار. أراد قومه الانتقام من إبراهيم فأوقدوا ناراً عظيمة وألقوه فيها. فقال الله تعالى في سورة الأنبياء: قلنا يا نار كوني برداً وسلاماً على إبراهيم. وهذا مشهد عظيم من الثبات والتوكل، فقد قال إبراهيم في موقفه المشهور حسبنا الله ونعم الوكيل كما ورد في صحيح البخاري عن ابن عباس. والدرس أن الله ينصر عبده المخلص في أشد المواقف، وأن الأخذ بالتوكل يكون بعد استفراغ الجهد.

المحطة الثالثة: الهجرة وبناء الكعبة. هاجر إبراهيم من أرضه، وأسكن زوجته هاجر وابنه إسماعيل في وادٍ غير ذي زرع عند البيت المحرم، وقال: ربنا إني أسكنت من ذريتي بواد غير ذي زرع عند بيتك المحرم ربنا ليقيموا الصلاة. وهذا يدل على أن غاية سكنى ذريته هناك كانت إقامة الصلاة. ثم جاء الله بالماء بزمزم، وصارت تلك المنطقة مركزاً مباركاً. ثم رفع إبراهيم وإسماعيل قواعد البيت، يقولان: ربنا تقبل منا إنك أنت السميع العليم. وفي ذلك درس عن الإخلاص في العمل وطلب القبول لا مجرد الإنجاز.

المحطة الرابعة: الابتلاء بالذبح. من أعظم الابتلاءات ما ذكره الله في سورة الصافات حين رأى إبراهيم في المنام أنه يذبح ابنه، فعرضه على ابنه، فقال الابن يا أبت افعل ما تؤمر ستجدني إن شاء الله من الصابرين. فلما أسلما وتله للجبين نادى الله أن يا إبراهيم قد صدقت الرؤيا، وفداه بذبح عظيم. وأصل هذه القصة سبب مشروعية الأضحية في عيد الأضحى. والدرس هو التسليم لأمر الله والثقة بحكمته، وأن الله لا يريد إيذاء عباده بل اختبار صدقهم وهو رحيم بهم.

ومن الدروس العامة في سيرة إبراهيم: أن التوحيد يُدعى إليه بالحكمة والموعظة الحسنة، فلا يكفي الغضب ولا الجدال العقيم. وأنه كان أمة، أي جامعاً لخصال الخير، ولم يكن من المشركين. وأنه كان كثير الدعاء، يدعو لذريته ولأهل مكة ولنفسه بالثبات، ومن أدعيته ربنا واجعلنا مسلمين لك ومن ذريتنا أمة مسلمة لك. وأنه حليم أواه منيب، كما وصفه القرآن، فكان رحيماً حتى بقوم لوط يجادل لهم.

كيف نستفيد منها في حياتنا؟ للمسلم المعاصر أن يستلهم من إبراهيم الثبات في مواجهة الضغوط الاجتماعية حين تخالف قيمه، فيعتز بدينه دون تعالٍ. وللآباء أن يتعلموا من إبراهيم حسن المحاورة مع الأبناء، فقد حاور ابنه بلطف وأخذ برأيه في أمر عظيم. وللأسرة أن تقرأ قصة إبراهيم قبل عيد الأضحى لتفهم أصل الشعيرة بدل الاقتصار على الجانب الاجتماعي. وللداعية أن يقتدي بأدب إبراهيم في الدعوة حتى مع من عاداه.

وتنبغي الإشارة إلى أن بعض ما يتداول من تفاصيل في قصة إبراهيم، كأشكال محددة للنار أو أحاديث طويلة عن سنوات حياته، لم يثبت في مصادر صحيحة، والأفضل الاقتصار على ما ورد في القرآن والسنة الصحيحة. ومن أراد التوسع فليرجع إلى كتب التفسير المعتمدة وقصص الأنبياء الموثوقة.

وفي الخلاصة: قصة إبراهيم عليه السلام مدرسة في التوحيد والثبات والتسليم، فيها دعوة وهجرة وبناء وابتلاء وفداء. ومن تأمل فيها وجد أن الإخلاص لله وحده هو الذي يمنح الإنسان القوة والطمأنينة في أصعب المواقف. وللتوسع في تفاصيل الآيات يرجع إلى أهل التفسير المعتمدين.`,
  }),
  longformArticle({
    id: "longform-moderation-israf",
    title_ar: "الاعتدال وترك الإسراف في المال والطعام: توجيه القرآن والسنة",
    title_en: "Moderation and Avoiding Waste in Money and Food: Quran and Sunnah Guidance",
    slug: "moderation-and-avoiding-waste-in-islam",
    summary_ar: "بيان موقف الإسلام من الإسراف والتبذير والاعتدال في الإنفاق والطعام، وخطوات عملية لتنظيم الميزانية وتقليل الهدر في البيت.",
    summary_en: "Islam's stance on extravagance and waste, moderation in spending and food, and practical steps to organize a household budget.",
    author: "فريق التحرير في ذِكر",
    tags: ["الاعتدال", "الإسراف", "الميزانية", "الأخلاق"],
    category_id: "tazkiyah",
    metadata: {
      references: [
        { url: "https://quran.com/7/31", title_ar: "القرآن الكريم: الأعراف 31 — كلوا واشربوا ولا تسرفوا", source_type: "القرآن الكريم" },
        { url: "https://quran.com/17/26", title_ar: "القرآن الكريم: الإسراء 26-29 — ولا تبذر تبذيرا", source_type: "القرآن الكريم" },
        { url: "https://quran.com/25/67", title_ar: "القرآن الكريم: الفرقان 67 — وكان بين ذلك قواما", source_type: "القرآن الكريم" },
      ],
    },
    content_en: `Among the clearest marks of Islam is the middle course in everything: in worship, in food, in money, in speech. The Quranic direction on spending is plain:

> O children of Adam, take your adornment [i.e., wear your clothing] at every masjid, and eat and drink, but be not excessive. Indeed, He likes not those who commit excess.
> — Quran 7:31, Sahih International

The verse allows food and drink and forbids going past the limit. Waste is not the specialty of the rich: a person on a limited income can fall into it if he spends on what he does not need, or exposes himself to debt for the sake of refinements. In Surat al-Isra God set out the ruling on squandering:

> And give the relative his right, and [also] the poor and the traveler, and do not spend wastefully. Indeed, the wasteful are brothers of the devils
> — Quran 17:26-27, Sahih International

Squandering is spending money where it does not belong, or on what is forbidden, and it is worse than mere excess. In the verses that follow, God points to balance:

> And do not make your hand [as] chained to your neck or extend it completely and [thereby] become blamed and insolvent.
> — Quran 17:29, Sahih International

No stinginess and no excess. And He describes the servants of the Most Merciful in Surat al-Furqan:

> And [they are] those who, when they spend, do so not excessively or sparingly but are ever, between that, [justly] moderate
> — Quran 25:67, Sahih International

### On food in particular

At-Tirmidhi and Ahmad report that the Prophet ﷺ said that no human being fills a vessel worse than his stomach: a few mouthfuls that keep his back straight are enough for the son of Adam, and if it must be more, then a third for his food, a third for his drink and a third for his breath. That is health guidance and economy guidance at once. It does not mean deprivation. It calls for balance and warns against the fullness that harms the body and wastes the blessing.

### What waste looks like today

Buying a great deal of food and then throwing away a large part of it. Oversized banquets part of which is thrown out. Spending on brands and appearances in search of showing off. Buying new devices without need. Excessive use of water and electricity. Emotional shopping tied to offers and advertising. Among modern waste too are forgotten digital subscriptions paid monthly and never used. All of these are forms of squandering a blessing God has given.

### How to deal with it in practice

The first step is a clear monthly budget that divides income between essentials, saving, charity and extras. The second is planning the shopping list before going to the market and sticking to it. The third is cooking the right quantity and keeping good leftovers for later use, or giving them to those in need instead of throwing them away. The fourth is putting off an unnecessary purchase for three days to test whether the need is real. The fifth is reviewing monthly subscriptions and cancelling what is not used. The sixth is teaching children the value of the blessing by involving them in the planning and encouraging them to save and to give.

Leaving waste does not mean living in narrowness or denying oneself the good things, because God says:

> Say, "Who has forbidden the adornment of Allāh which He has produced for his servants and the good [lawful] things of provision?"
> — Quran 7:32, Sahih International

A Muslim enjoys what is lawful with moderation and gratitude, and sees the blessing as from God rather than from his own cleverness. Gratitude is among the greatest causes of a blessing remaining, and it shows in the work of handling it well.

### The social side

What is wasted in food and money at banquets and occasions could meet the need of families that go without. When a person remembers that among people there are those who cannot find their food, moderation turns into worship and into solidarity. A Muslim can set aside part of his budget for regular charity, even if it is small, because a little that continues is better than a great deal that stops.

### The opposite error

The error opposite to waste is a severe tightening that denies a person and his family their legitimate right. Islam forbids both ends; what is asked is the middle. The amount of moderation differs from one household to another according to income and need, so each person should weigh his affairs with justice and consult people of knowledge and reliable financial experience on large decisions such as borrowing and investment.

### In short

Moderation is a character that preserves money, health and relationships, and it is a repeated Quranic and prophetic direction. Whoever begins with small steps, such as a shopping list and a simple budget, finds that his life is lighter and the blessing in his money greater. This article is general guidance and does not replace consulting a specialist on complicated financial matters, or asking people of knowledge on the rulings of particular transactions.

### References

- Quran 7:31, 17:26-27, 17:29, 25:67 and 7:32, Sahih International, through the Quran.com API.
- Jami at-Tirmidhi 2380, on the stomach: sunnah.com/tirmidhi:2380

Quran text is quoted from the Madinah mushaf in the Hafs reading through the Quran.com API, and the hadith text from the Sunnah.com English translation. Everything else is editorial explanation by the Zikr team. This is educational material and not a fatwa, and it has not been reviewed by a specialised scholar.`,
    content_ar: `من أبرز سمات الإسلام الوسطية والاعتدال في كل شيء: في العبادة والطعام والمال والكلام. وقد جاء التوجيه القرآني واضحاً في الإنفاق، فقال الله تعالى في سورة الأعراف: وكلوا واشربوا ولا تسرفوا إنه لا يحب المسرفين. فالآية تبيح الطعام والشراب وتنهى عن تجاوز الحد. وليس الإسراف خاصاً بالأغنياء، فقد يقع فيه صاحب الدخل المحدود إذا أنفق على ما لا يحتاجه أو عرّض نفسه للديون من أجل الكماليات.

وفي سورة الإسراء بين الله حكم التبذير فقال: ولا تبذر تبذيراً إن المبذرين كانوا إخوان الشياطين. والتبذير إنفاق المال في غير موضعه أو في الحرام، وهو أشد من مجرد الزيادة. وفي الآيات التالية وجه الله إلى التوازن: ولا تجعل يدك مغلولة إلى عنقك ولا تبسطها كل البسط. أي لا بخل ولا إسراف. ثم وصف عباد الرحمن في سورة الفرقان بأنهم إذا أنفقوا لم يسرفوا ولم يقتروا وكان بين ذلك قواماً، أي وسطاً عدلاً.

وفي الطعام خاصة روى الترمذي وأحمد أن النبي ﷺ قال ما ملأ آدمي وعاء شراً من بطنه، حسب ابن آدم لقيمات يقمن صلبه، فإن كان لا محالة فثلث لطعامه وثلث لشرابه وثلث لنفَسه. وهذا توجيه صحي واقتصادي في آن. وهو لا يعني الحرمان، بل يدعو إلى التوازن ويحذر من الامتلاء الذي يضر الجسم ويضيع النعمة.

ما صور الإسراف الشائعة اليوم؟ كثرة شراء الطعام ثم رمي فائض كبير منه، والولائم المبالغ فيها التي يُرمى بعضها، والإنفاق على الماركات والمظاهر طلباً للتفاخر، وشراء الأجهزة الجديدة دون حاجة، والاستخدام المفرط للماء والكهرباء، والتسوق العاطفي المرتبط بالعروض والإعلانات. ومن الإسراف الحديث أيضاً الاشتراكات الرقمية المنسية التي تُدفع شهرياً دون استخدام. وكلها صور من هدر النعمة التي أنعم الله بها.

كيف نعالج الإسراف عملياً؟ الخطوة الأولى وضع ميزانية شهرية واضحة تقسم الدخل بين الاحتياجات الأساسية والادخار والصدقة والكماليات. الثانية تخطيط قائمة المشتريات قبل الذهاب إلى السوق والالتزام بها. الثالثة طهي الكمية المناسبة وحفظ بقايا الطعام الصالح للاستعمال لاحقاً أو إعطاؤه للمحتاجين بدل رميه. الرابعة تأجيل الشراء غير الضروري ثلاثة أيام لاختبار الحاجة الحقيقية. الخامسة مراجعة الاشتراكات الشهرية وإلغاء ما لا يُستخدم. السادسة تعليم الأطفال قيمة النعمة بإشراكهم في التخطيط وتشجيعهم على الادخار والتصدق.

ولا يعني ترك الإسراف أن يعيش الإنسان في ضيق أو يمتنع عن الطيبات. فقد قال الله تعالى في سورة الأعراف: قل من حرم زينة الله التي أخرج لعباده والطيبات من الرزق. فالمسلم يتمتع بالحلال باعتدال وشكر، ويرى النعمة من الله لا من ذكائه وحده. والشكر من أعظم أسباب بقاء النعمة، ويظهر في العمل بحسن التصرف فيها.

وهناك وجه اجتماعي للقضية: ما يُهدر من الطعام والمال في الولائم والمناسبات قد يسد حاجة أسر محتاجة. وعندما يتذكر الإنسان أن في الناس من لا يجد طعامه، يتحول الاعتدال إلى عبادة وتضامن. ويمكن للمسلم أن يخصص جزءاً من ميزانيته للصدقة المنتظمة، ولو كان صغيراً، فالقليل الدائم خير من الكثير المنقطع.

ومن الأخطاء المقابلة للإسراف التقتير الشديد الذي يحرم الإنسان وأهله حقهم المشروع. والإسلام ينهى عن الطرفين، فالمطلوب هو القوام. وقد يختلف مقدار الاعتدال من أسرة لأخرى بحسب الدخل والحاجة، ولذلك ينبغي أن يزن كل إنسان أموره بعدل وأن يستشير أهل العلم والخبرة المالية الموثوقين في القرارات الكبيرة، كالاستدانة والاستثمار.

وفي الخلاصة: الاعتدال خلق يحفظ المال والصحة والعلاقات، وهو توجيه قرآني ونبوي متكرر. ومن بدأ بخطوات صغيرة، كقائمة مشتريات وميزانية بسيطة، وجد أن حياته أخف وأن بركة ماله تزيد. وهذا المقال إرشاد عام ولا يغني عن استشارة مختص في الأمور المالية المعقدة وعن سؤال أهل العلم في الأحكام الفقهية للمعاملات.`,
  }),
];

export const longformEditorialArticles: StaticArticle[] = [...baseLongformEditorialArticles, ...longformExtraBatch1, ...longformExtraBatch2];

export function getLongformEditorialArticle(slug: string): StaticArticle | null {
  return longformEditorialArticles.find((article) => article.slug === slug) ?? null;
}
