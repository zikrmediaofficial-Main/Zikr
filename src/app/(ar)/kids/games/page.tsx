import { ContentGuide } from "@/components/content/content-guide";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import KidsGamesIndex from "@/features/kids/components/games/games-index";

// Static by design: the games index ships its own client bundle and reads nothing
// per request, so it is prerendered at build and served from static assets.
export const dynamic = "force-static";

export const metadata: Metadata = pageMetadata({
  title: "عالم ذِكر للأطفال | الألعاب",
  description: "ألعاب تعليمية آمنة وأصلية للأطفال ضمن عالم ذِكر.",
  path: "/kids/games",
});

/**
 * The guide under the games index is page copy, not game data, so it follows the URL
 * tree like every other server page. It used to be Arabic-only on the English mirror:
 * nine Arabic strings sat under the English heading on /en/kids/games.
 */
const guide = {
  ar: {
    title: "دليل الألعاب التعليمية",
    intro:
      "ألعاب قسم الأطفال مصممة لتقسيم التعلم إلى خطوات قصيرة: سؤال، اختيار، ترتيب، تكرار أو نشاط قصصي.",
    items: [
      "كل لعبة يجب أن توضح هدفها قبل البدء حتى يعرف الطفل ما الذي يتدرب عليه.",
      "النتيجة تستخدم لتوجيه التقدم والشارات داخل عالم ذِكر، وليست اختبارًا مدرسيًا رسميًا.",
      "يفضل للوالدين مراجعة اللعبة أول مرة والتأكد من أنها مناسبة لعمر الطفل ومستوى فهمه.",
      "عند عدم توفر بيانات اللعبة، تعرض الصفحة حالة عدم التوفر بدل إنشاء أسئلة أو مصادر غير موثقة.",
    ],
    links: [
      { label: "مغامرات الأطفال", href: "/kids/adventures" },
      { label: "التقدم", href: "/kids/progress" },
    ],
    note: "أولوية قسم الأطفال هي السلامة والوضوح والمحتوى الموثق؛ لا نستخدم محتوى تجريبيًا على أنه مادة تعليمية نهائية.",
  },
  en: {
    title: "A guide to the learning games",
    intro:
      "The kids games break learning into short steps: a question, a choice, an ordering, a repetition, or a story activity.",
    items: [
      "Every game states its goal before it starts, so the child knows what they are practising.",
      "Scores guide progress and badges inside ZIKR Kids. They are not a school exam.",
      "Parents should play a game once before handing it over, and check that it suits the child's age and reading level.",
      "When a game's data is unavailable, the page says so instead of inventing questions or sources.",
    ],
    links: [
      { label: "Kids adventures", href: "/kids/adventures" },
      { label: "Progress", href: "/kids/progress" },
    ],
    note: "Safety, clarity and sourced content come first in the kids area. We never present placeholder material as finished teaching content.",
  },
} as const;

export default async function KidsGamesPage() {
  const locale = await getRequestLocale();
  const copy = guide[locale];
  return (
    <>
      <KidsGamesIndex />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          title={copy.title}
          intro={copy.intro}
          items={[...copy.items]}
          links={[...copy.links]}
          note={copy.note}
        />
      </div>
    </>
  );
}
