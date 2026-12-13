import type { ReactNode } from "react";
import { ADMIN_TYPE } from "./admin-type";

/**
 * البطاقة الواحدة في لوحة الإدارة. كل شاشة كانت ترسم سطحها بنفسها:
 * `rounded-2xl border border-brand-gold/10 bg-black/15 p-5` هنا، و`bg-black/20`
 * هناك، وبلا حدود في ثالثة. هذا المكوّن هو السطح الوحيد.
 */
export function AdminCard({
  title,
  description,
  action,
  children,
  className = "",
  padded = true,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={`rounded-2xl border border-brand-gold/10 bg-black/15 ${padded ? "p-4 md:p-5" : ""} ${className}`}>
      {title || action ? (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title ? <h2 className={ADMIN_TYPE.sectionTitle}>{title}</h2> : null}
            {description ? <p className={`mt-1 ${ADMIN_TYPE.meta}`}>{description}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** شبكة البطاقات: عمود على الهاتف، وعمودان أو ثلاثة على العرض الكبير. */
export function AdminCardGrid({ children, columns = 3 }: { children: ReactNode; columns?: 2 | 3 | 4 }) {
  const layout = columns === 2 ? "sm:grid-cols-2" : columns === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2 xl:grid-cols-3";
  return <div className={`grid gap-4 ${layout}`}>{children}</div>;
}
