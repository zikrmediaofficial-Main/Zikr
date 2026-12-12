import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The review list was a second route rendering the same component as the queue
 * with one flag set. It is a filter on the queue now, so the old door still
 * opens the same list instead of becoming a 404 for anyone holding the link.
 */
export default function AdminVideoReviewPage() {
  redirect("/admin/video/requests?filter=review");
}
