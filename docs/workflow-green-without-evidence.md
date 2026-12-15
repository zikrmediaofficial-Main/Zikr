# Green without evidence: workflow exit audit

Scope: all 72 workflow YAML files at `f714c4a9`. Line numbers refer to that commit, before this fix moves any steps. The sweep examined 40 literal shell or embedded-language zero-exit hits, then checked their enclosing steps. This list is about early success without evidence. It does not treat every optional step or `continue-on-error` as a defect.

## Required work that can go green without happening

| File and line | What the zero masks | Can that condition make the run fail? |
| --- | --- | --- |
| `deploy-cloudflare.yml:399` | Missing Cloudflare credentials: no public Worker deployed. | Before: no. This change: yes, before the build. |
| `deploy-cloudflare.yml:467,502,559,622,644,679,727,775` | The same missing credentials suppress the admin Worker upload, admin service-role setup and data/asset proofs, assistant/YouTube key provisioning, public-key mirroring and the served-commit check. | Before: no for each of the eight exits. This change: yes for all eight. |
| `deploy-cloudflare.yml:848` | HTTP 429 or Cloudflare 1027 can leave search entirely unverified with a green job. | Before: no. This change: yes. Search fails the run after normal health, contrast and rollback checks have had their turn; search refusal alone does not roll back the Workers. |
| `deploy-netlify.yml:49` | Missing Netlify credentials: a manual deploy can report green after building only. | No. Open; confirm whether this fallback is still wanted before changing or removing it. |
| `publish-social.yml:132,169` | Invalid Facebook or YouTube credential JSON silently becomes not ready; that hides a bad response from the shell's warning branch. With no verified provider, the run can claim no queue item (`publish-social.yml:219`). | No for both parse failures. Open; fail closed on queue claims, but distinguish malformed responses from healthy disabled providers. |

## Deliberate no-ops and degraded checks

| File and line | What the run actually did | Can that condition make the run fail? |
| --- | --- | --- |
| `deploy-cloudflare.yml:59,64` | At 59, an unreadable main tip is warning-only and freshness is not established; it does not skip the deploy. At 64, a superseded commit explicitly sets `stale=true` and skips deployment in favor of a newer commit. A green stale run is not a deploy receipt. | No for either branch. |
| `deploy-cloudflare.yml:600` | Admin data probe was refused at the edge; this step does not prove the Worker can read data. An independent re-probe is the stated fallback. | No on edge refusal; yes on a confirmed bad reply from the Worker. |
| `deploy-cloudflare.yml:816` | Worker upload succeeded, but quota blocked the served-commit check. The summary already says the served commit is unverified. | No on quota refusal; yes if the Worker answers with the wrong commit. |
| `deploy-cloudflare.yml:941,956-960` | Missing or unreadable contrast artifact switches to the committed measurement, potentially from a different build. Fixed here to name the fallback, age in days and what was not established. | No, by design; degraded evidence is now explicit. |
| `deploy-cloudflare.yml:983-986` | Empty route list ends the contrast step. A true no-scope diff is fine, but the command also swallows route discovery errors and can report those as no-scope. Identified, not changed here. | No on empty output, including when discovery failed. |
| `deploy-cloudflare.yml:1064` | The contrast assertion returns success when a prior step owns the missing report (earlier red or no routable scope). It still fails when a report had pages and every one was unread. The assertion is unchanged; the branch dispatch tests that failure. | No on its missing-report branch; yes when it receives a nonempty all-unmeasured report. |
| `deploy-cloudflare.yml:1267` | No artifact in the capture job sets `stale=true`; later steps capture it. The exit does not claim capture already happened. | Not at that exit; the later capture can report a failed job, currently nonblocking. |
| `recitation-timings-nightly.yml:48`, `refresh-offline-content.yml:110`, `resource-usage-daily.yml:52` | An unchanged result was checked. No commit or PR update needed. | No at each verified no-change exit. |
| `site-health.yml:148`, `workers-quota-alert.yml:114` | A recent issue comment was checked. The check ran; an additional notification was intentionally suppressed. | No at either deduplication exit. |
| `android-release-signing-preflight.yml:59-71` | Line 59 is the configured branch and validation follows. The unconfigured branch instead ends successfully after an explicit notice that tags remain unsigned, a documented policy rather than signing evidence. | No if signing is unconfigured; configured-but-invalid inputs can fail validation. |

The other explicit zero hits are a healthy probe returning 200, checked release or preview state, comments, or a generated no-op stub for an import graph with no admin sources. They do not claim a missing action occurred. The separate out-of-scope checks above remain open where noted; this change does not change other workflows' policies.
