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
      group="audio"
      title="الصوت والوسائط"
      home="/admin/audio"
      error={error}
      reset={reset}
    />
  );
}
