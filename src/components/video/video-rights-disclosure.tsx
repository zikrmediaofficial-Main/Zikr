import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";

const RIGHTS_POINTS = [
  "المشاهد المرئية من إنتاج المنصة أو من أصول مجانية مرخّصة للاستخدام التجاري، ولا نستخدم مقاطع أو موسيقى من مصادر غير مرخّصة.",
  "الصوت: التلاوة تسجيل لقارئ معروف، ويُذكر اسمه وترخيص التلاوة في الفيديو نفسه وفي وصفه. أما التعليق الصوتي في بقية الفيديوهات فمن تسجيلنا.",
  "لا يظهر في الفيديوهات الأنبياء ولا الصحابة ولا الملائكة بأي صورة بشرية؛ يظهرون كأضواء أو رموز فقط.",
];

export type VideoRecitation = {
  reciterAr: string;
  licence: string;
};

/**
 * The reciter and licence a video row recorded, when it recorded them.
 *
 * The block below used to say «التعليق الصوتي من تسجيلنا» on every video, including quran
 * videos whose audio is a third-party recitation. That was a false statement on a live page,
 * and the missing credit was the other half of it. A row that names its reciter gets the
 * line; a row that does not still gets the honest general wording.
 */
export function readVideoRecitation(metadata: Record<string, unknown> | undefined): VideoRecitation | null {
  const reciterAr = typeof metadata?.reciterNameAr === "string" ? metadata.reciterNameAr.trim() : "";
  const licence = typeof metadata?.reciterLicence === "string" ? metadata.reciterLicence.trim() : "";
  return reciterAr ? { reciterAr, licence } : null;
}

/**
 * Rights and AI disclosure shown under every public video.
 *
 * The statements here are deliberately narrow: they describe how ZIKR produces
 * its videos (own assets, recorded recitation credited to its reciter, source-locked
 * religious text) and what AI may touch, without claiming anything about a specific
 * episode that the platform cannot verify.
 */
export function VideoRightsDisclosure({
  tone = "dark",
  recitation = null,
}: {
  tone?: "light" | "dark";
  recitation?: VideoRecitation | null;
}) {
  const isLight = tone === "light";
  return (
    <Card
      className={`p-6 space-y-4 ${isLight ? "border-brand-gold/25 bg-white/70" : "bg-black/30 border-brand-gold/30"}`}
      dir="rtl"
    >
      <h2 className={`text-lg font-bold ${isLight ? "text-[#8a6828]" : "text-brand-gold"}`}>الحقوق والإفصاح</h2>
      <ul className={`space-y-2 text-sm leading-7 ${isLight ? "text-brand-emeraldDeep/85" : "text-brand-cream/80"}`}>
        {RIGHTS_POINTS.map((point) => (
          <li key={point} className="flex items-start gap-2">
            <span aria-hidden="true" className={`mt-1 ${isLight ? "text-brand-gold" : "text-brand-gold"}`}>◆</span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
      {recitation ? (
        <p className={`text-sm leading-7 ${isLight ? "text-brand-emeraldDeep/85" : "text-brand-cream/80"}`}>
          تلاوة هذا الفيديو: {recitation.reciterAr}
          {recitation.licence ? ` — ${recitation.licence}` : ""}
        </p>
      ) : null}
      <p className={`text-sm leading-7 ${isLight ? "text-brand-emeraldDeep/75" : "text-brand-cream/70"}`}>
        قد تُستخدم أدوات الذكاء الاصطناعي في توليد المشاهد المرئية والتعليق الصوتي. النص الديني مقفل من
        مصدر منشور، ولا يُنشئ الذكاء الاصطناعي آية ولا حديثًا ولا ينسب قولًا إلى عالم أو كتاب بغير أصله.
      </p>
      <p className={`text-sm leading-7 ${isLight ? "text-brand-emeraldDeep/60" : "text-brand-cream/60"}`}>
        التفاصيل في{" "}
        <Link
          href="/editorial-policy"
          className={`underline decoration-brand-gold/40 underline-offset-4 hover:decoration-brand-gold ${
            isLight ? "text-[#8a6828]" : "text-brand-gold"
          }`}
        >
          سياسة التحرير وحقوق المحتوى
        </Link>
        .
      </p>
    </Card>
  );
}
