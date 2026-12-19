import type { Metadata, Viewport } from "next";
import "../globals.css";
import { buildRootMetadata, rootViewport, RootDocument } from "@/components/layout/root-document";

/**
 * جذر لوحة الإدارة: مستند بلا شريط الموقع العام.
 *
 * كانت اللوحة تحت (ar)، فورثت SiteShell: شريط الموقع العام بأقسامه، ورابط تحميل
 * التطبيق، وزر «تسجيل الدخول» — فوق شريط اللوحة الذي يقول super admin. أي أن كل
 * صفحة من صفحات الإدارة كانت تقول للمشغّل شيئين متناقضين عن جلسته، وتدفع ثمن شريط
 * لا يخصّها في كل فريم.
 *
 * ولا يمكن إصلاح ذلك بمكوّن داخل (ar): التخطيط الأب يُرسم دائمًا. فيأخذ /admin جذره
 * الخاص في مجموعة مسار لا تغيّر الرابط: /admin يبقى /admin، وتُسحب منه أشياء الموقع
 * العام بدل أن تُخفى عنه.
 */
export const viewport: Viewport = rootViewport;

export function generateMetadata(): Promise<Metadata> {
  return buildRootMetadata("ar");
}

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <RootDocument locale="ar" chrome="panel">
      {children}
    </RootDocument>
  );
}
