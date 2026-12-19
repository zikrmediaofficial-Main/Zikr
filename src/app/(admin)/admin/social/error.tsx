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
      group="social"
      title="النشر والنمو"
      home="/admin/social"
      error={error}
      reset={reset}
    />
  );
}
