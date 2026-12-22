import { redirect } from "next/navigation";

// أداء الهوك صار تبويبًا داخل صفحة الجودة والأداء. العنوان القديم يبقى ويعمل بالتحويل.
export default function AdminVideoPerformanceAlias() {
  redirect("/admin/video/quality?tab=performance");
}
