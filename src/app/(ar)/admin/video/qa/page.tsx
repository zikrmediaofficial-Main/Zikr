import { redirect } from "next/navigation";

// ضبط الجودة صار تبويبًا داخل صفحة الجودة والأداء. العنوان القديم يبقى ويعمل بالتحويل.
export default function AdminVideoQaAlias() {
  redirect("/admin/video/quality?tab=checks");
}
