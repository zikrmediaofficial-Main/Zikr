import { redirect } from "next/navigation";

// مكتبة المقاطع صارت تبويبًا داخل مكتبات الفيديو. العنوان القديم يبقى ويعمل بالتحويل.
export default function AdminVideoClipsAlias() {
  redirect("/admin/video/library?tab=clips");
}
