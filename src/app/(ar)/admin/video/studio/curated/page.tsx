import { redirect } from "next/navigation";

// المحتوى الموثق صار تبويبًا داخل مكتبات الفيديو. العنوان القديم يبقى ويعمل بالتحويل.
export default function AdminVideoCuratedAlias() {
  redirect("/admin/video/library?tab=curated");
}
