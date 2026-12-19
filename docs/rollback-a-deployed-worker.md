# Rolling a Worker back to the version that was serving

Written on 19 December 2026, after a deploy put a build live that threw `error code: 1101` on every
invocation while the edge cache kept serving the old HTML. The site looked fine until something
uncached was requested, and then every route, every API call and every path no handler owns answered
17 bytes of `error code: 1101`.

## The recipe that works

The Cloudflare API endpoint that reads like the right one does not exist on this account:

```
POST /accounts/{account_id}/workers/scripts/{script}/deployments/{deployment_id}/rollback
  -> 405 {"code":1001,"error":"method_not_allowed"}
```

What works is creating a new deployment pinned to the version you want, at 100%:

```
POST /accounts/{account_id}/workers/scripts/{script}/deployments
  -d '{"versions":[{"version_id":"<version_id>","percentage":100}]}'
  -> {"success":true,"errors":[]}
```

It is not a rollback in the API's language; it is a forward deployment of an old version, and it
shows up in the list as a new deployment with the old version id. That is fine and it is reversible
the same way.

## Finding the version id

```
GET /accounts/{account_id}/workers/scripts/{script}/deployments
```

Each deployment carries `created_on` and `versions[0].version_id`. The version that was serving before
the bad one is the second entry, and its `created_on` is when that build finished uploading. Pick the
version by its timestamp against the deploy run, not by guessing which commit it corresponds to - the
deployment record does not carry the commit, and `/api/health` is exactly the thing that is down when
you need it.

## All three Workers, not just the public one

A deploy uploads `zikr`, then `zikr-admin`, then `zikr-cron-trigger`, minutes apart. If the build is
broken at Worker initialisation, all three are broken and all three need pinning back, and they must
be pinned to versions from the same deploy or the admin panel asks the public Worker for chunk hashes
it no longer serves. On 19 December that was `4d06cab7` (public), `260214c1` (admin) and `5c11a9d3`
(cron), all from the 12:30Z deploy.

## Proving it worked

From outside, with a browser user agent, all uncached:

| request | healthy | what a broken Worker answers |
|---|---|---|
| `/api/health?cb=<nonce>` | 200, JSON with `commit` | 500, 17 bytes, `error code: 1101` |
| `/robots.txt?cb=<nonce>` | 200 with the disallow list | 500, 17 bytes |
| `/no-such-path-<nonce>` | 404 with the app's error page | 500, 17 bytes |
| `/en/kids?cb=<nonce>` | 200 | 500, 17 bytes |

The nonce has to be a real query string. Appending `&cb=` to a path with no `?` requests
`/api/health&cb=...`, which answers 404 and reads like a second outage; that mistake was made while
diagnosing this one.

`/api/health` is the only one of the four that names the served commit, so read the commit off it
rather than off the deploy run's conclusion. A run can conclude success while the Worker answers
nothing - that is the defect this document exists beside.

## What was missing that let it happen

Every guard in `deploy-cloudflare.yml` ran before the upload and none of them fetched an uncached path
afterwards, so the run was green while production answered 1101 to everything. The gate belongs after
the upload: those four requests, uncached, failing the run on anything but the healthy column above.
