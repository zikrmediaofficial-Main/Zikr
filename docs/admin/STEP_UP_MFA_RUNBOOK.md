# Admin Step-Up MFA Runbook

Review finding P3 (2026-12-02): the internal step-up flow had no documentation or
operations guide. This runbook closes that gap.

## What step-up is

Sensitive admin actions require a fresh second factor (Supabase MFA AAL2) in
addition to the normal role permission. The guard lives in
`src/features/admin/services/security.ts`:

- `requireAdminStepUp(permission, nextPath, forceMfa)` for server-rendered admin
  pages/actions. Redirects to `/admin/security/step-up?next=<safe path>` when the
  current session is not AAL2.
- `requireAdminStepUpApi(permission, nextPath, forceMfa)` for API routes. Returns
  `403 { error: "step_up_required", nextPath }` when step-up is needed, and `503`
  when the assurance level cannot be verified (fail closed).

The `next` path is sanitized with `sanitizeInternalPath` and restricted to
`/admin` or `/admin/*`, so the step-up page cannot be used as an open redirect.

## Where it is enforced

Step-up protects destructive or high-impact actions, including content publishing
and deletion, surah metadata edits (review P1), library mutations, video retry /
re-render, social account linking and publishing toggles, and settings changes.
When adding a new sensitive action, wrap it with the same guard and extend
`scripts/verify-admin-action-guards.mjs` so the coverage is contract-tested.

## The policy switch

`admin_settings.require_mfa_for_destructive` controls whether destructive actions
demand step-up:

- Read per request by the guard.
- If the read fails, the guard fails closed and still requires step-up.
- Some actions pass `forceMfa = true` and require step-up regardless of the
  switch.

Do not disable the switch in production without the site owner's explicit
instruction, and record the change in the admin audit log.

## Enrolling an authenticator

1. Sign in to the admin account.
2. Open the security page and enroll a TOTP authenticator (Supabase MFA).
3. Verify a code once to reach AAL2; the session keeps its assurance level until
   sign-out.

## Operations

- **Stuck on the step-up page:** the session is not AAL2. Re-verify the
  authenticator code. If the account lost its factor, reset MFA for the user from
  the Supabase dashboard and re-enroll.
- **503 from a step-up API guard:** the assurance check could not run (auth
  service issue). This is a fail-closed response, not a permission denial. Retry
  after the auth service recovers; do not bypass the guard.
- **`step_up_required` in a client:** follow `nextPath`; it is already sanitized
  to stay inside `/admin`.
- **Verifying coverage:** run `node scripts/verify-admin-action-guards.mjs` and
  the step-up contract tests (`scripts/tests/admin-video-retry-step-up.test.mjs`,
  `scripts/tests/admin-mfa-policy-toggle.test.ts`).

## Production verification checklist (read-only)

Before calling the production admin section fully verified, run a read-only pass
with separate accounts per role (moderator, content manager, super admin):

1. Confirm 401/403 for signed-out and wrong-role access on each guarded page and
   API.
2. Confirm each step-up action redirects to / returns `step_up_required` without
   AAL2 and succeeds with AAL2, without performing a real publish/delete.
3. Confirm RLS and grants in Supabase match the migration contract
   (`pnpm security:anon-grants:check`).
4. Confirm OAuth callback configuration per `docs/CANONICAL_AUTH_CONFIG.md`.
