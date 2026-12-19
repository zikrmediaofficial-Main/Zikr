# Which project serves the site

Written 2026-12-19 after a red "Cloudflare Pages" check cost two lanes twenty minutes
each. The fact below gets re-derived from scratch every time somebody sees that red, so
it lives here.

## The apex is the Worker

`zikrmediaofficial.dpdns.org` is served by the Cloudflare **Worker** named `zikr`.

- `wrangler.jsonc` sets `"main": "worker.ts"`, so the Worker is the application.
- `.github/workflows/deploy-cloudflare.yml` uploads it: the log line is
  `Uploaded zikr (… sec)`.
- The proof of which one answers is the app's own health read:

  ```
  curl -s "https://zikrmediaofficial.dpdns.org/api/health?cb=$(date +%s)"
  {"ok":true,"service":"zikr","runtime":"cloudflare-workers","commit":"…"}
  ```

  `runtime: cloudflare-workers` and a `commit` that matches the dispatched deploy is
  what "the Worker is live" looks like. Nothing else answers at the apex.

## Cloudflare Pages is staging and preview, not production

Two Pages projects exist, and neither is on the apex:

| project | domains | what it is |
|---|---|---|
| `zikr-staging-pages` | `zikr-staging-pages.pages.dev` | a **staging** project with an empty `build_config` - it runs no build at all, uploads `public/` as assets, and serves nobody at the apex |
| `zikr-static` | `zikr-static.pages.dev`, `preview.zikrmediaofficial.dpdns.org` | the prerendered-pages preview, published manually by `.github/workflows/pages-preview.yml`, which states in its own header that nothing there touches the production hostname |

So a red **Cloudflare Pages** check means a staging or preview upload failed. It does
**not** mean visitors are being served an old build, and it does not mask anything: the
deploy that reaches visitors is the Worker, and `/api/health` is what proves it.

The check is also **advisory**: the branch protection on `main` requires only
`ZIKR / Quality Gate` and `CI mirror: config-guard`. A red Pages check blocks nothing,
which is deliberate - a slow full preview build on the critical path of every merge is
how lanes learn to merge around required checks.

## The one failure this check has produced

On 2026-12-19 two staging builds failed with no annotations, which reads as a mystery
because it is not a compile error - it is wrangler validating assets at upload:

```
Error: Pages only supports files up to 25 MiB in size
  public/offline-content/v1/hadith.json is 96.1 MiB in size
Failed: error occurred while validating assets in your output directory.
```

A refreshed snapshot grew that file from 13.1 MiB to 96.1 MiB; the change was reverted
(99556b86) and the size is now guarded on the required path by
`scripts/check-upload-asset-sizes.mjs` in the Quality Gate, so an oversized asset fails
a gate in seconds instead of failing a deploy an hour later.

Branches cut before that revert keep failing the staging Pages check until they merge
`main`; `PUT /pulls/<n>/update-branch` is enough to re-run it.

## Deletion candidate, not a risk

`zikr-staging-pages` runs no build and is unreachable from the apex. It is dead weight
that produces red checks someone then has to explain. Deleting it is on the list and is
not urgent.
