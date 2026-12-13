// The registry moved to src/lib/secrets/secret-registry.ts: the login sync reads
// it from outside the admin tree, because the public Worker build deletes
// src/features/admin and the sign-in callback must still be able to sync.
export * from "@/lib/secrets/secret-registry";
