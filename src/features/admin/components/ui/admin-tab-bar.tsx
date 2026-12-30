import { LocaleLink as Link } from "@/components/layout/locale-link";

/**
 * شريط التبويبات الواحد.
 *
 * كان كل شريط يُكتب بيده: أربعة أشبار في أربع شاشات، بثلاثة مقاسات وخطين
 * وسلوكين — بعضها روابط تحمل التبويب في العنوان، وبعضها أزرار تحتفظ بالحالة في
 * المتصفح فلا يمكن مشاركة التبويب ولا يعمل زر الرجوع. هنا الشكل واحد والتبويب
 * رابط دائمًا، والشكلان البصريان (`pill` و`underline`) خيار واحد لا نسختان.
 */
export type AdminTabItem = { key: string; label: string; description?: string };

const PILL_ACTIVE = "border-brand-gold/40 bg-brand-gold/15 text-brand-gold";
const PILL_IDLE = "border-brand-gold/15 text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold";

export function AdminTabBar({
  label,
  items,
  active,
  hrefFor,
  variant = "pill",
}: {
  /** What the bar is a bar of, read aloud: «تبويبات المحتوى». */
  label: string;
  items: readonly AdminTabItem[];
  active: string | null | undefined;
  hrefFor: (key: string) => string;
  variant?: "pill" | "underline" | "segmented";
}) {
  if (variant === "segmented") {
    return (
      <nav aria-label={label} className="grid grid-cols-3 gap-2 rounded-2xl border border-brand-gold/10 bg-black/20 p-1.5">
        {items.map((item) => {
          const selected = item.key === active;
          return (
            <Link
              key={item.key}
              href={hrefFor(item.key)}
              aria-current={selected ? "page" : undefined}
              className={`rounded-xl px-3 py-3 text-center text-sm font-semibold transition ${
                selected ? "bg-brand-gold text-brand-emeraldDeep" : "text-brand-cream/60 hover:bg-white/5"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  if (variant === "underline") {
    return (
      <nav aria-label={label} className="border-b border-brand-gold/10 pb-px">
        <ul className="flex gap-1 overflow-x-auto" role="list">
          {items.map((item) => {
            const selected = item.key === active;
            return (
              <li key={item.key} className="shrink-0">
                <Link
                  href={hrefFor(item.key)}
                  aria-current={selected ? "page" : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-t-xl border-b-2 px-4 py-3 text-sm transition ${
                    selected
                      ? "border-brand-gold bg-brand-gold/10 font-semibold text-brand-gold"
                      : "border-transparent text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => {
        const selected = item.key === active;
        return (
          <Link
            key={item.key}
            href={hrefFor(item.key)}
            aria-current={selected ? "page" : undefined}
            className={`rounded-xl border px-4 py-2 text-sm transition-colors ${selected ? PILL_ACTIVE : PILL_IDLE}`}
          >
            <span className="font-semibold">{item.label}</span>
            {item.description ? <span className="mr-2 text-[11px] text-brand-cream/40">{item.description}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
