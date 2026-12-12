import { SectionTabs } from "@/components/layout/section-tabs";

const tabs = [
  { href: "/library", ar: "المقالات", en: "Articles" },
  { href: "/library/knowledge", ar: "المواد المعرفية", en: "Knowledge" },
];

export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={tabs} label="أرفف المكتبة" />
      {children}
    </>
  );
}
