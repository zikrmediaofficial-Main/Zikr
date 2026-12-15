/**
 * The rights disclosure's sentences, as data.
 *
 * They live here rather than inline in the component so a test can assert what a reader is
 * actually told in each case, instead of matching a string in the source - which is how the
 * old test kept passing on the wording of a comment after the rendered copy had changed.
 *
 * The audio sentence is the one that has to vary. A row that records its reciter gets the line
 * naming him, and the sentence may then promise that credit. A row that does not - the
 * twenty-one published before the CC0 swap - renders no reciter line, so promising one would be
 * a disclosure that promises something the page does not show, which is the fault this block
 * exists to prevent.
 */

export type VideoRecitation = {
  reciterAr: string;
  licence: string;
};

const VISUALS_POINT =
  "المشاهد المرئية من إنتاج المنصة أو من أصول مجانية مرخّصة للاستخدام التجاري، ولا نستخدم مقاطع أو موسيقى من مصادر غير مرخّصة.";

const FIGURES_POINT =
  "لا يظهر في الفيديوهات الأنبياء ولا الصحابة ولا الملائكة بأي صورة بشرية؛ يظهرون كأضواء أو رموز فقط.";

const OWN_NARRATION = "أما التعليق الصوتي في بقية الفيديوهات فمن تسجيلنا.";

const RECITATION_CREDITED_POINT =
  "الصوت: التلاوة تسجيل لقارئ معروف، ويُذكر اسمه وترخيص التلاوة هنا وفي وصف الفيديو. " + OWN_NARRATION;

const RECITATION_UNCREDITED_POINT = "الصوت: التلاوة تسجيل لقارئ معروف. " + OWN_NARRATION;

export function videoRightsPoints(recitation: VideoRecitation | null): readonly string[] {
  return [
    VISUALS_POINT,
    recitation ? RECITATION_CREDITED_POINT : RECITATION_UNCREDITED_POINT,
    FIGURES_POINT,
  ];
}

export const VIDEO_RIGHTS_AI_POINT =
  "قد تُستخدم أدوات الذكاء الاصطناعي في توليد المشاهد المرئية والتعليق الصوتي. النص الديني مقفل من مصدر منشور، ولا يُنشئ الذكاء الاصطناعي آية ولا حديثًا ولا ينسب قولًا إلى عالم أو كتاب بغير أصله.";

export const VIDEO_RIGHTS_POLICY_LABEL = "سياسة التحرير وحقوق المحتوى";
