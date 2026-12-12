import { SectionTabs } from "@/components/layout/section-tabs";

const tabs = [
  { href: "/wird", ar: "ورد اليوم", en: "Daily portion" },
  { href: "/wird/wird/memorization", ar: "خطة الحفظ", en: "Memorisation" },
  { href: "/wird/plan", ar: "الختمة", en: "Full reading" },
];

export default function WirdLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={tabs} label="وردي" />
      {children}
    </>
  );
}
