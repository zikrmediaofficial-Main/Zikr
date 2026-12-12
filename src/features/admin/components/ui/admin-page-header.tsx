import type { ReactNode } from "react";
import { ADMIN_TYPE } from "./admin-type";

/**
 * رأس الصفحة الواحد: أين أنا، ما هذه الشاشة، وماذا أفعل فيها. كانت كل شاشة تكتب
 * رأسها بيدها، فاختلفت الأسطر والأحجام وترتيب زر الإجراء.
 */
export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
  back,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="rounded-3xl border border-brand-gold/15 bg-gradient-to-br from-brand-gold/10 via-black/20 to-black/5 p-6 md:p-8">
      {back ? (
        <a href={back.href} className="text-xs text-brand-gold/70 underline-offset-4 hover:underline">
          ← {back.label}
        </a>
      ) : null}
      {eyebrow ? <p className={ADMIN_TYPE.eyebrow}>{eyebrow}</p> : null}
      <h1 className={`mt-2 ${ADMIN_TYPE.pageTitle}`}>{title}</h1>
      {description ? <p className={`mt-2 max-w-3xl ${ADMIN_TYPE.body}`}>{description}</p> : null}
      {meta ? <div className={`mt-3 flex flex-wrap items-center gap-2 ${ADMIN_TYPE.meta}`}>{meta}</div> : null}
      {actions ? <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
