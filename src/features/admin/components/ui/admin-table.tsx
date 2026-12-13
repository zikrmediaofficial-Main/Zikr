import type { ReactNode } from "react";
import { AdminEmptyState } from "./admin-empty-state";
import { ADMIN_TYPE } from "./admin-type";

export type AdminColumn<T> = {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  align?: "start" | "end";
  className?: string;
};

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
}: {
  columns: readonly AdminColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  caption?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  unavailable?: boolean;
  dense?: boolean;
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
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-start text-sm">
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
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={`px-2 ${dense ? "py-1.5" : "py-2.5"} align-top text-brand-cream/75 ${column.align === "end" ? "text-end" : "text-start"} ${column.className ?? ""}`}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
