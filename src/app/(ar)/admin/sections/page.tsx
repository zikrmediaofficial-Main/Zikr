import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import AdminSectionsClient from "./sections-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "الأقسام وترتيبها | الأدمن" };

export default async function AdminSectionsPage() {
  await requireAdminPermission("sections.read");
  return (
    <Container className="py-8">
      <AdminSectionsClient />
    </Container>
  );
}
