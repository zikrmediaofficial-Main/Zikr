import type { ReactNode } from "react";
import "../globals.css";
import { RootDocument } from "@/components/layout/root-document";

/**
 * جذر صفحات المعاينة التي تُرسم منها الفريمات.
 *
 * يستخدم نفس مستند اللوحة (chrome="panel") لا نسخة ثانية منه: الفريم يجب أن يُرسم
 * من نفس الشجرة التي تُشحن، وإلا صار الفريم وصفًا لشيء آخر.
 *
 * لا يُشحن للعامة: الصفحة تحته تُرجع 404 خارج بيئة التطوير.
 */
export default function PreviewRootLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument locale="ar" chrome="panel">
      {children}
    </RootDocument>
  );
}
