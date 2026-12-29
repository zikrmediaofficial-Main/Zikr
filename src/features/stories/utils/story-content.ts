/**
 * تقسيم متن القصة إلى كتل: عنوان أو فقرة.
 *
 * السبب: صفوف `stories` كُتبت بعلامات تخفيض (`#`، `##`)، وصفحة القصة تعرض `content`
 * نصًّا كما هو، فظهرت العلامات على الصفحة حرفين قبل كل عنوان. والتقسيم هنا لا يفسّر
 * تخفيضًا كاملًا، وإنما يعرف شيئين فقط: سطر يبدأ بعلامات ثم مسافة عنوان، وما بينهما فقرة.
 * وما ليس من هذين يبقى نصًّا كما كتبه المحرر.
 *
 * وهذا الملف مكتوب بجافاسكربت خالص داخل ملف `.ts` عن قصد: يُقرأ ويُشغَّل في فحص بلا بناء،
 * والأنواع تُستنتج منه.
 */

/** كتلة واحدة من متن القصة. */
export type StoryContentBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string };
export function parseStoryContent(
  content: string | null | undefined,
  title?: string | null,
): StoryContentBlock[] {
  const text = String(content ?? "");
  const lines: string[] = text.split(/\r?\n/);
  const blocks: StoryContentBlock[] = [];
  let paragraph: string[] = [];

  const flush = (): void => {
    if (paragraph.length === 0) return;
    const joined = paragraph.join(" ").replace(/\s+/g, " ").trim();
    if (joined) blocks.push({ kind: "paragraph", text: joined });
    paragraph = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].trim() });
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }
    paragraph.push(trimmed);
  }
  flush();

  // العنوان الأول في المتن يعيد عنوان الصفحة نفسها، فيُسقط ولا يُكرَّر على القارئ.
  if (blocks.length > 0 && blocks[0].kind === "heading" && blocks[0].level === 1) {
    const same = String(title ?? "").trim();
    if (!same || blocks[0].text === same) blocks.shift();
  }

  return blocks;
}
