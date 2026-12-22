import { redirect } from "next/navigation";

// السير التحريري صار تبويبًا داخل /admin/content. العنوان القديم يبقى ويعمل بالتحويل.
export default function AdminEditorialAlias() {
  redirect("/admin/content?tab=editorial");
}
