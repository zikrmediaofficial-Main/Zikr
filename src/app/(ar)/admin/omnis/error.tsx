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
      group="omnis"
      title="مركز أومني"
      home="/admin/omnis"
      error={error}
      reset={reset}
    />
  );
}
