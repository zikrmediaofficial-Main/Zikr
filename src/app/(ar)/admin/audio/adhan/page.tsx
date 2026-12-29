import { redirect } from "next/navigation";

// مكتبة الأذان ليست صفحة مستقلة: هي تبويب «أذان الصلاة» داخل /admin/site-audio،
// وهو المدير نفسه لجدول site_audio_assets الذي كانت هذه الصفحة تقرأه للقراءة فقط.
// صفحتان لجدول واحد، إحداهما لا تفعل شيئًا لا تفعله الأخرى. العنوان القديم يبقى
// ويعمل بالتحويل، والتبويب الافتراضي في المدير هو الأذان، فالقارئ يصل إلى ما جاء له.
export default function AdminAudioAdhanAlias() {
  redirect("/admin/site-audio");
}
