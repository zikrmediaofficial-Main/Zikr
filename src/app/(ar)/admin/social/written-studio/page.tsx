import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import WrittenStudioClient from "./written-studio-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مصنع المنشورات المكتوبة | الأدمن" };

export default async function AdminWrittenStudioPage() {
  const profile = await requireAdminPermission("social.read");
  const canManageKids = hasAdminPermission(profile.role, "kids.manage");
  return (
    <Container className="py-8">
      <WrittenStudioClient canManageKids={canManageKids} />
    </Container>
  );
}
