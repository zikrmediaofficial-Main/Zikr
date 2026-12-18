import { requireAdminPermission } from '@/features/admin/services/admin';
import { videoAreaAccess } from '@/features/admin/video-control/video-area-access';
import { AdminVideoClipsClient } from '@/features/admin/video-studio/components/admin-video-clips-client';

export const dynamic = 'force-dynamic';

export default async function AdminVideoClipsPage() {
  const admin = await requireAdminPermission('video.read');
  return <AdminVideoClipsClient canManage={videoAreaAccess(admin.role).canManage} />;
}
