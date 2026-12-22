import { redirect } from "next/navigation";

// المكتبة صارت تبويبًا داخل /admin/content. العنوان القديم يبقى ويعمل بالتحويل،
// فلا رابط قديم ولا إشارة مرجعية تنكسر.
export default function AdminLibraryAlias() {
  redirect("/admin/content?tab=library");
}
