import type { ReactNode } from "react";
import { ADMIN_TYPE } from "./admin-type";

/**
 * حالة الفراغ الواحدة. كانت كل شاشة تكتب جملتها بنفسها: «لا توجد بيانات.»،
 * «لا توجد نتائج مسجلة بعد.»، «التوزيع غير متاح بسبب فشل القراءة.» — والفرق بين
 * «لا شيء بعد» و«تعذّرت القراءة» يضيع بينها. هنا الحالتان مختلفتان بالبنية لا بالكلمات.
 */
export function AdminEmptyState({
  title,
  description,
  action,
  tone = "empty",
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  tone?: "empty" | "unavailable" | "error";
}) {
  const frame =
    tone === "error"
      ? "border-red-500/25 bg-red-500/10"
      : tone === "unavailable"
        ? "border-amber-400/25 bg-amber-400/5"
        : "border-brand-gold/10 bg-black/10";
  return (
    <div role={tone === "empty" ? "status" : "alert"} className={`rounded-xl border p-4 text-center ${frame}`}>
      <p className="text-sm font-semibold text-brand-cream/75">{title}</p>
      {description ? <p className={`mt-1 ${ADMIN_TYPE.meta}`}>{description}</p> : null}
      {action ? <div className="mt-3 flex justify-center">{action}</div> : null}
    </div>
  );
}
