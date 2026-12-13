"use client";

import { AdminGroupError } from "../_components/admin-group-error";

export default function GroupError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AdminGroupError
      group="video"
      title="مركز الفيديو والإنتاج"
      home="/admin/video"
      error={error}
      reset={reset}
    />
  );
}
