import { pageMetadata } from "@/lib/site";
import { KidsSectionNavigation } from "@/features/kids/components/kids-section-navigation";

export const metadata = pageMetadata({
  title: "قسم الأطفال",
  description: "عالم ذِكر للأطفال: ألعاب تعليمية ومغامرات آمنة وأنشطة تساعد الطفل على التعلم والمرح.",
  path: "/kids",
});

export default function KidsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="kids-room">
      <KidsSectionNavigation />
      {children}
    </div>
  );
}
