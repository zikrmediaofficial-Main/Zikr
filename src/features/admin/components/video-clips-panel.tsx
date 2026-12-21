import { requireAdminPermission } from '@/features/admin/services/admin';
import { videoAreaAccess } from '@/features/admin/video-control/video-area-access';
import { AdminVideoClipsClient } from '@/features/admin/video-studio/components/admin-video-clips-client';

// لوحة المقاطع الجاهزة: كانت صفحة مستقلة على /admin/video/clips، وهي الآن تبويب داخل مكتبة الفيديو.
// نفس الصلاحية (video.read للعرض، والتحكم لما يملكه الدور) ونفس المكوّن.
export async function VideoClipsPanel() {
  const admin = await requireAdminPermission('video.read');
  return <AdminVideoClipsClient canManage={videoAreaAccess(admin.role).canManage} />;
}
