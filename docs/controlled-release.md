# ZIKR Controlled Release

## Development policy

ZIKR does not use Vercel Git integration as the production deployment loop.

- Pull requests and main run the GitHub quality gate.
- GitHub Actions also runs the read-only Supabase Production Health gate against the live production project.
- The canonical command is `pnpm verify`.
- Routine CircleCI source verification and background runs are disabled to avoid duplicate plan usage; CircleCI remains for Android build/signing after the Admin Release service creates the semantic release tag, plus explicitly enabled recovery/release pipelines.
- Cloudflare Workers deploy only from `.github/workflows/deploy-cloudflare.yml`; a push to the protected branch is the only automatic path, and the manual release calls the same workflow.
- No feature-branch or ordinary main push is expected to create a Vercel production deployment.
- Production deployment is performed only by the manual Vercel release workflow.

## Phase release policy

A phase is release-ready only when its branch is complete and the pull request quality gate is green.

1. Finish the phase on its feature branch.
2. Open or update the pull request to main.
3. Wait for ZIKR Quality Gate to pass.
4. Review the final diff, paths, checks, migrations, and phase acceptance criteria.
5. Merge to main.
6. Manually run ZIKR Production Release from main.
7. Enter RELEASE as confirmation and provide the phase or milestone name.
8. The release workflow re-runs `pnpm verify:pr` on the exact release commit before Vercel deployment.
9. Vercel deploys the prebuilt artifact once.
10. Verify the resulting production deployment is READY and points to the exact release commit.

## Required GitHub Actions secrets

The controlled release workflow reads these GitHub Actions secrets (prefer the dedicated production Environment):

- `ZIKR_VERCEL_TOKEN` (preferred), with `VERCEL_DEPLOY_TOKEN` or `VERCEL_TOKEN` as compatibility aliases.
- `SUPABASE_DB_URL` (preferred) or `POSTGRES_URL_NON_POOLING`.
- `SUPABASE_ACCESS_TOKEN` for deploying approved Edge Functions.

The Vercel team and project IDs are non-secret deployment identity values pinned in the workflow, not GitHub secrets. Never commit deployment tokens, database passwords, or Supabase service-role keys.

## Current production identity (verified 2026-11-24)

- GitHub repository: `zikrmediaofficiall/Zikr` (repository ID `1416064644`)
- Vercel project: `zikr`
- Vercel project ID: `prj_aruq5Q3gsE8DhgV86iIvz2WrVzEj`
- Vercel team ID: `team_AIjRfjTq0HWRiTWbvTVpVolg`
- Supabase project ref: `zqtssvlvmkzeeyqghqfk`
- Production domain: `https://zikrmediaofficial.vercel.app`

These identifiers were rechecked through the connected GitHub, Vercel, and Supabase project contexts. Keep them aligned with `.github/workflows/release-finalization.yml`. Never commit deployment tokens, database passwords, or Supabase service-role keys.

## Important

The current GitHub connector does not expose branch-protection or ruleset write operations. The quality workflow is implemented, but whether its checks are formally required for merging must be verified in GitHub Repository Settings; configure required status checks there before treating the gate as mandatory.


## Cryptographically signed Git tags

GitHub REST's annotated-tag creation endpoint cannot create a cryptographic signature. ZIKR uses two protected GitHub Actions workflows and never labels a REST-created tag as signed.

1. From the Admin Release Center, run the read-only Android signing preflight on the exact current `main` SHA.
2. The preflight runs in the protected `android-release-signing` Environment, imports the owner-managed GPG private key, checks its exact fingerprint, verifies a signed test payload, and then asks GitHub the question that matters: the newest signed release tag must come back from the API as `verification.verified` with reason `valid`, and its signature must verify locally against the pinned fingerprint. That is the same answer a username key listing was standing in for, taken from the artifact instead of a name that can be misspelled or deleted.
3. Only after that exact-SHA preflight passes does the Admin Release action create the atomic version metadata commit on `main`.
4. The Admin Release service dispatches `sign-android-release-tag.yml` with the semantic tag and exact prepared commit SHA.
5. The protected signing runner creates an annotated tag using `git tag -s`, verifies it locally with `git verify-tag`, pushes it, then requires GitHub API verification `verified=true`, `reason=valid`, and the exact expected target SHA.
6. Only then is the Draft Release created. The tag push starts the existing CircleCI signed Android build. The GitHub asset publisher independently verifies the cryptographic signature and source SHA before upload/publication.

### GitHub Environment `android-release-signing`

Required secrets:
- `ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY`: ASCII-armored GPG private key.
- `ANDROID_RELEASE_TAG_GPG_PASSPHRASE`: GPG passphrase (may be empty only for an unencrypted key).

Required environment variables:
- `ANDROID_RELEASE_TAG_GPG_FINGERPRINT`: trusted 40-character primary key fingerprint.
- `ANDROID_RELEASE_SIGNING_EMAIL`: email registered on the GitHub owner's GPG key.
- `ANDROID_RELEASE_SIGNING_NAME`: tagger display name.
- `ANDROID_RELEASE_SIGNING_GITHUB_USER`: informational label for the GitHub account where the public GPG key and signer email are registered. The preflight no longer looks this account up: the gate is GitHub's verification of the newest signed release tag, which fails the run when the key is not registered with a verified signer email.

The public key must be uploaded to a GitHub user account that has the signer email verified, and that account may differ from the organization or repository owner. If any setting is absent or mismatched, the preflight fails without creating a version commit or tag. The signing workflow re-reads the pushed tag and requires GitHub's verification before it creates the draft release, so a key that stops being registered fails the signing run rather than showing up later as an unverified tag. Never delete or retarget an existing immutable release to retrofit a signature.
