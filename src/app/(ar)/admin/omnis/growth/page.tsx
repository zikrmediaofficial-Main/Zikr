import { redirect } from "next/navigation";

// النمو والإيرادات صار تبويبًا داخل مركز التحليلات؛ العنوان القديم يبقى يعمل ويحوّل.
export default function GrowthAnalyticsRedirect() {
  redirect("/admin/analytics?tab=growth");
}
