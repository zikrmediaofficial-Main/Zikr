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
      group="analytics"
      title="التحليلات"
      home="/admin/analytics"
      error={error}
      reset={reset}
    />
  );
}
