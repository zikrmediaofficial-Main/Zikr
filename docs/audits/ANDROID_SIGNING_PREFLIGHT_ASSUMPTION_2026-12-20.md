# The Android signing preflight fails on a tag shape it does not understand

Measured 19-20 December 2026, on main at `91d6038d` and on the nine main pushes before it.

`Android tag signing preflight` (`.github/workflows/android-release-signing-preflight.yml`) has been red on every push to
main since 17:37 on 19 December: ten runs, ten failures, the same line each time. It is not a credential problem and it
is not caused by the credential rotation that night. It is the gate's assumption about how release tags are made.

## What it reads

From the release Environment, not repository-wide:

| Name | Kind | Value at the time of measurement |
| --- | --- | --- |
| `ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY` | secret | imported cleanly |
| `ANDROID_RELEASE_TAG_GPG_PASSPHRASE` | secret | worked: the step signed a payload and verified it |
| `ANDROID_RELEASE_TAG_GPG_FINGERPRINT` | variable | `855606391C0E7A1BBFD27CEEE35ABBEE124EAEF4` |
| `ANDROID_RELEASE_SIGNING_EMAIL` | variable | `zikrmediaofficial.contactt@gmail.com` |
| `ANDROID_RELEASE_SIGNING_NAME` | variable | `ZIKR Release Tag Signing` |
| `GH_TOKEN` | `github.token` | the automatic token, not a PAT |

The step gets as far as importing the key, matching the pinned fingerprint, clearsigning a payload and verifying it:
`Good signature from "ZIKR Release Tag Signing <zikrmediaofficial.contactt@gmail.com>"`. So the key, the passphrase and the
account's registration of that key are all intact. The commit at `v1.1.24` carries a `gpgsig` from that key.

## What it assumes, and what is actually true

The step then reads the newest release tag and requires it to verify as a signed tag:

```
##[error]The newest release tag v1.1.24 does not verify against the imported signing key
error: v1.1.24: cannot verify a non-tag object of type commit.
```

`git cat-file -t v1.1.24` answers `commit`, not `tag`. So do `v1.1.23` and `v1.1.22`. The only annotated tag in the recent
set is `signing-proof-2026-12-19`. Every `v1.1.x` release tag is a lightweight pointer to a commit, so the preflight's
requirement cannot be satisfied by any of them, and it never could.

The gate therefore fails on the shape of the tag rather than on the signature. A gate that fails for a reason nobody reads,
ten runs in a row, stops being a gate: the red becomes background and the next real failure arrives inside it.

## What it should check instead

1. Resolve the tag to the commit it points at, and check that commit's signature against the pinned fingerprint. That is
   the object that actually carries the code.
2. Check that the tag resolves to exactly the target SHA, so a tag pointing somewhere else cannot pass on a signed commit.
3. Keep the existing checks that already work: the key imports, the fingerprint matches, the passphrase signs, and the
   identity in the tagger line is the configured signer.

That is stricter than today's rule, not weaker: today a lightweight tag cannot pass at all, and a signed annotated tag is
checked without asking which commit it names.

Separately, release tagging should produce signed annotated tags (`git tag -s`), so the original expectation becomes true
rather than being removed. Both changes together mean a release has a signed tag object and a signed commit, and the gate
reads the one it names.

## How this was found

The parent asked whether the red was a consequence of rotating two exposed GitHub credentials that night. It was not: the
key imported, the fingerprint matched, and the passphrase produced a valid signature before the tag check ran. The failing
line names the tag, and `git cat-file -t` names its type. Nothing was changed to reach this conclusion; the workflow, the
secrets and the tags are as they were.
