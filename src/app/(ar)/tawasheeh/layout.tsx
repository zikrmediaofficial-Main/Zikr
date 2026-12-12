import { pageMetadata } from '@/lib/site';
import { SectionTabs } from "@/components/layout/section-tabs";

export const metadata = pageMetadata({
  title: 'التواشيح والشعر',
  description: 'دليل تفاعلي للاستماع إلى التواشيح والابتهالات وقراءة الشعر الإسلامي، مع إظهار مصادر التسجيلات.',
  path: '/tawasheeh',
  noindex: true,
});

const tabs = [
  { href: "/tawasheeh", ar: "التواشيح", en: "Tawasheeh" },
  { href: "/tawasheeh/tawasheeh/poetry", ar: "الشعر الإسلامي", en: "Poetry" },
];

export default function TawasheehLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={tabs} label="التواشيح والشعر" />
      {children}
    </>
  );
}
