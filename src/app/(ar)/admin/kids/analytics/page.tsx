import { redirect } from "next/navigation";

// تحليلات الأطفال صارت تبويبًا داخل مركز التحليلات؛ العنوان القديم يبقى يعمل ويحوّل.
export default function KidsAnalyticsRedirect() {
  redirect("/admin/analytics?tab=kids");
}
