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
      group="content"
      title="إدارة المحتوى"
      home="/admin/content"
      error={error}
      reset={reset}
    />
  );
}
