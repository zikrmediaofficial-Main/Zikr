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
      group="security"
      title="الأمان والصلاحيات"
      home="/admin/security"
      error={error}
      reset={reset}
    />
  );
}
