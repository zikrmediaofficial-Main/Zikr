import type { ReactNode } from "react";
import { AdminEmptyState } from "./admin-empty-state";
import { ADMIN_TYPE } from "./admin-type";

type AdminColumnBase<T> = {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  align?: "start" | "end";
  className?: string;
};

/**
 * A cell that holds a value with spaces in it wraps: a title, a description, a note.
 * A rule that suits one kind of cell decides the fate of another: padding, then break, then row
 * height have each been that rule in this primitive. So there is a rule per cell type, and a
 * fixture set that carries a long value in every column that can hold one, because a short value
 * and an empty one both pass a layout that a real slug breaks.
 *
 * A cell that holds a machine value does not break: a slug, a permission, an id, a path. Breaking
 * `social.publish_now` at an arbitrary character gives `social.pu blish_now`, which a reader cannot
 * recognise. So a machine value is `break: "keep"`: it stays on one line, the column takes the
 * value's own width, and the table scrolls sideways rather than hiding anything.
 *
 * Hiding a value is a separate decision and it costs the information: `admin_secret_expor…`
 * identifies nothing, and this primitive used to do that by default, which meant every new table
 * started out truncating and was only fixed if somebody looked at the render. So the default is
 * now that nothing is hidden, and truncation is opt-in, fixed-width and impossible to do silently:
 * `truncate: true` requires a `title` that returns the full value, so a narrow column still lets a
 * reader recover what it cut. A column that is too wide costs space; a column that truncates costs
 * the answer.
 */
export type AdminColumn<T> = AdminColumnBase<T> &
  (
    | { break?: "wrap"; truncate?: false; title?: never }
    | { break: "keep"; truncate?: false; title?: never }
    | { break: "keep"; truncate: true; title: (row: T) => string }
  );

/**
 * الجدول الواحد. كانت الشاشات تكتب `<table>` بيدها بمقاسات وخطوط مختلفة، وبعضها
 * بلا رأس على الهاتف. هنا: تمرير أفقي على الضيق، رأس ثابت اللغة، وحالة فراغ
 * واحدة بدل جدول فارغ لا يقول شيئًا.
 */
export function AdminTable<T>({
  columns,
  rows,
  getRowKey,
  caption,
  emptyTitle = "لا توجد صفوف بعد.",
  emptyDescription,
  unavailable = false,
  dense = false,
  minWidthClassName = "min-w-[36rem]",
}: {
  columns: readonly AdminColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  caption?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  unavailable?: boolean;
  dense?: boolean;
  /**
   * How narrow the table may get before it scrolls instead of compressing.
   *
   * A table with four columns fits anywhere; a table with eight does not, and a browser asked to
   * fit eight columns into one card does not shrink the text, it shrinks the columns: the widest
   * cell becomes a strip one character wide and the row grows to a page. So a screen that carries
   * many columns says so here, and the table keeps its width and scrolls inside its card, which
   * the scroll container already announces with an edge shadow.
   */
  minWidthClassName?: string;
}) {
  if (!rows.length) {
    return (
      <AdminEmptyState
        tone={unavailable ? "unavailable" : "empty"}
        title={unavailable ? "البيانات غير متاحة حاليًا." : emptyTitle}
        description={unavailable ? "تعذّرت قراءة المصدر؛ هذا ليس صفرًا." : emptyDescription}
      />
    );
  }

  return (
    // The table scrolls sideways on a narrow screen, and a scroll container that cuts a column
    // at its edge reads as broken unless it says so. admin-table-scroll paints an edge shadow
    // that appears only on the side where content continues (the background-attachment trick),
    // so a reader sees there is more rather than guessing from a half word.
    <div className="admin-table-scroll min-w-0 overflow-x-auto">
      {/* A cell that receives a slug, an email or a title has to break somewhere: without
          overflow-wrap a long value pushes out of its cell and collides with the next one, which
          on a phone reads as two values run together. Wrapping beats clipping here because the
          full value stays readable without a hover. */}
      <table className={`w-full ${minWidthClassName} border-collapse text-start text-sm`}>
        {caption ? <caption className={`pb-2 text-start ${ADMIN_TYPE.meta}`}>{caption}</caption> : null}
        <thead>
          <tr className="border-b border-brand-gold/15 text-[11px] text-brand-cream/60">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-2 ${dense ? "py-1.5" : "py-2"} font-semibold ${column.align === "end" ? "text-end" : "text-start"} ${column.className ?? ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)} className="border-b border-brand-gold/5 last:border-0 hover:bg-brand-gold/5">
              {columns.map((column) => {
                const keeps = column.break === "keep";
                const truncates = keeps && column.truncate === true;
                return (
                  <td
                    key={column.key}
                    className={`px-2 ${dense ? "py-1.5" : "py-2.5"} align-top text-brand-cream/75 ${keeps ? "" : "[overflow-wrap:anywhere]"} ${column.align === "end" ? "text-end" : "text-start"} ${column.className ?? ""}`}
                  >
                    {keeps ? (
                      // A machine value stays whole: a slug, a permission or an id broken anywhere
                      // is unreadable. By default it keeps its own width and the table scrolls; a
                      // column that opts into truncation gets a fixed width, an ellipsis and the
                      // full value in a title, so what it cuts can still be read off the row.
                      // bdi gives a Latin machine value its own direction context, so the ellipsis
                      // lands at the value's own end instead of being decided by the RTL table.
                      <span
                        dir="ltr"
                        title={truncates ? column.title(row) : undefined}
                        className={`block text-start ${truncates ? "w-[10rem] max-w-full truncate" : "whitespace-nowrap"}`}
                      >
                        <bdi>{column.render(row)}</bdi>
                      </span>
                    ) : (
                      column.render(row)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {/* A shadow alone is a hint; a sentence is an instruction. On a phone the table is wider
          than the screen by design, so it says so once rather than leaving a half word to explain. */}
      <p className="mt-1 text-[11px] text-ink-faint sm:hidden">اسحب الجدول أفقيًا لعرض بقية الأعمدة.</p>
    </div>
  );
}
