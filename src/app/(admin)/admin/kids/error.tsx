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
      group="kids"
      title="عالم الأطفال"
      home="/admin/kids"
      error={error}
      reset={reset}
    />
  );
}
