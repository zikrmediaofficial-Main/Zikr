// The permission matrix is read by public code (the profile service resolves a
// role on every sign-in), so it lives outside the admin feature. This module
// stays as the admin-side entry point so existing imports keep working.
export * from "@/lib/access/admin-permissions";
