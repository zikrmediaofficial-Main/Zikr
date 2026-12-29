import type { Metadata } from "next";
import AdminMediaClient from "../media/media-client";
import { requireAdminPermission } from "@/features/admin/services/admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مكتبة الوسائط والذاكرة | الأدمن" };

export default async function AdminMemoryPage() {
  await requireAdminPermission("media.read");
  return <AdminMediaClient />;
}
