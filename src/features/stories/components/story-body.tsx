import { parseStoryContent } from "../utils/story-content";

/**
 * متن القصة: عناوين وفقرات، بدل عرض النص كما هو.
 *
 * الصفحة كانت تعرض `content` داخل `whitespace-pre-wrap`، وصفوف القصص كُتبت بعلامات
 * تخفيض، فظهر `##` على الصفحة قبل كل عنوان. والعرض هنا يفصل العنوان عن الفقرة ويُسقط
 * العنوان الأول لأنه مكرر لعنوان الصفحة، ولا يفسّر تخفيضًا آخر: التعداد والتشديد يبقيان
 * نصًّا كما كُتبا.
 */
export function StoryBody({ content, title }: { content: string; title?: string }) {
  const blocks = parseStoryContent(content, title);

  return (
    <div className="prose prose-lg max-w-none text-brand-emeraldDeep/85">
      {blocks.map((block, index) =>
        block.kind === "heading" ? (
          <h2
            key={index}
            className={
              block.level === 1
                ? "mb-3 mt-8 text-2xl font-bold leading-snug text-brand-emeraldDeep"
                : "mb-2 mt-8 text-xl font-bold leading-snug text-brand-emeraldDeep"
            }
          >
            {block.text}
          </h2>
        ) : (
          <p key={index} className="mb-4 leading-9">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
