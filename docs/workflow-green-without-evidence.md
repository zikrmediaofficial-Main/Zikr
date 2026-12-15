# Workflow controls that get scope wrong

1. An exit reports success for work that did not happen.
2. A default expands to everything when no scope was named.

Scope: all 72 workflow YAML files at `f714c4a9`. Line numbers refer to that commit, before this fix moves any steps. The sweep examined 40 literal shell or embedded-language zero-exit hits, then checked their enclosing steps. This list is about early success without evidence. It does not treat every optional step or `continue-on-error` as a defect.

## Shape 1: Success for work that did not happen

| File and line | What the zero masks | Can that condition make the run fail? |
| --- | --- | --- |
| `deploy-cloudflare.yml:399` | Missing Cloudflare credentials: no public Worker deployed. | Before: no. This change: yes, before the build. |
| `deploy-cloudflare.yml:467,502,559,622,644,679,727,775` | The same missing credentials suppress the admin Worker upload, admin service-role setup and data/asset proofs, assistant/YouTube key provisioning, public-key mirroring and the served-commit check. | Before: no for each of the eight exits. This change: yes for all eight. |
| `deploy-cloudflare.yml:848` | HTTP 429 or Cloudflare 1027 can leave search entirely unverified with a green job. | Before: no. This change: yes. Search fails the run after normal health, contrast and rollback checks have had their turn; search refusal alone does not roll back the Workers. |
| `deploy-netlify.yml:49` | Missing Netlify credentials: a manual deploy can report green after building only. | No. Open; confirm whether this fallback is still wanted before changing or removing it. |
| `publish-social.yml:132,169` | Invalid Facebook or YouTube credential JSON silently becomes not ready; that hides a bad response from the shell's warning branch. With no verified provider, the run can claim no queue item (`publish-social.yml:219`). | No for both parse failures. Open; fail closed on queue claims, but distinguish malformed responses from healthy disabled providers. |

### Shape 1 controls: deliberate no-ops and degraded checks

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

## Shape 2: Defaults that expand the work

Input audit at `40cfdc1b`: inspected all 72 workflow files, including manual and reusable entry points and the scripts invoked by material defaults. 70 files parsed with `workflow_dispatch`, 34 of those declare inputs. `deploy-cloudflare.yml` also has a reusable entry point. `preview-contrast.yml` had a parse error at this revision; its two proposed trigger paths were inspected separately. File names below are under `.github/workflows/` unless a script path is given. No production workflows were dispatched to test these cases.

### Large or surprising effects, first

| File and line | What omission does | Is that what the caller would expect? |
| --- | --- | --- |
| `apply-corpus-narrative-migrations.yml:16-25,40-67,89-99,137-138` | With no `only`, the apply step attempts the entire 27-file list at this revision. Before #626, `backfill` alone also falls through to apply, then records the named file. #626's reviewed condition separates backfill-only but still admits two blanks. | No for a blank or backfill-only request. Require selected files or an explicit `all` mode; admin lane owns the fix. |
| `apply-library-search-migration.yml:6-10,27-30,51-60` | No selectors or confirmation. Dispatch attempts a fixed three-file production apply, including `20261216120000`, which #626 marks for quarantine rather than execution. | A fixed apply job is expected to write, but replaying a quarantined migration is not. Admin lane notified. |
| `set-youtube-thumbnails.yml:9-18,46-56`; `scripts/jobs/set-youtube-thumbnails.ts:35-60,67-68` | Missing `video_id` takes batch mode and ignores even a supplied `cover_url`. It scans up to 500 published queue rows matching the generated-cover folder and can write thumbnails to the eligible YouTube videos. `--missing` does not check that a current YouTube thumbnail is missing. | The input description advertises a batch, but omission or a cover-only dispatch should not authorize it. Make single-video and explicit bulk modes separate. |
| `generate-ai-video.yml:20-29,80-84,100-116,323-324` | With both proof flags absent, main runs the normal pipeline. With `caption_render_check=true` only, the caption fixture runs **and** the normal production generator can run, because the generator excludes only the alert flag. `batch_size` is 3 for the normal manual default and falls back to 13 when absent in the runtime context; Admin settings can override it. | Normal generation is expected for a normal dispatch, not for the proof described as generation-free. #629 adds both exclusions. |
| `publish-social.yml:11-19,38-46` | A green main video workflow can wake the publisher without a successful `generate` job; existing date and due-time filters still constrain what publishes. A manual request with the default `publish_queue` operation also drains eligible rows, with a configured batch of 5. | The manual publish action is named. The upstream proof is not a publish trigger. #632 checks the real `generate` result of the exact attempt. |
| `link-related-content.yml:7-19,56-65`; `scripts/link-related-content.ts:34-35,63-104,130-137` | Omitted `dry_run` is false on a main dispatch, so it rebuilds and writes relations across its eligible content sources rather than printing a plan. The scheduled job deliberately does the same. | The linker name and `dry_run=false` are visible, but manual inspection is not the safe default. Preserve the schedule; leave a blank/manual run as preview unless writes are chosen. |
| `verse-reflections.yml:9-39,62-66,97-98`; `scripts/jobs/verse-reflections.ts:75-76,89-92,130-138` | Both approval fields empty normally starts up to 5 generated queue reflections and can write them (`dry_run=false`). Supplying one of `approved_row` and `approved_text` alone also falls through to that batch, rather than rejecting the incomplete one-row approval. | Ordinary bounded drafting is the named default. Batch drafting in response to half a one-row approval is not; reject incomplete pairs. |
| `publish-stall-guard.yml:12-31,58-61,97-104`; `scripts/jobs/publish-stall-guard.ts:240-275` | Blank grace is 90 minutes; omitted dry-run/issue-only flags allow real alert channels, issue activity and a publisher recovery dispatch if a stall is detected. A normal idle check does not take the alarm path. | Expected for the scheduled guard, easy to miss on a manual diagnostic. No all-queue write is introduced by the default. |

### Large actions whose scope is already explicit

| File and line | What omission does | Is that what the caller would expect? |
| --- | --- | --- |
| `release-finalization.yml:7-19,36,446-533,547-552` | A blank skip reason runs four named Supabase Edge Function deploy steps and the normal Cloudflare release. No omission bypasses the required `RELEASE` confirmation. | Yes, after explicit release authorization. The field tells a caller blank means deploy. |
| `deploy-cloudflare.yml:9-16,44-72,100-112`; `deploy-netlify.yml:9-19,40-51` | The deploy workflows take no target inputs. The Cloudflare job targets the eligible main tip and both Workers; the Netlify workflow builds and asks for a production deploy. | Yes for a deliberate deploy click. The separate problem is when a named deploy turns green without uploading anything (shape 1). |
| `apply-hadith-index-migrations.yml:12-13,29-31,69-74`; `apply-tiktok-provider-migration.yml:12-13,29`; `apply-videos-public-read-policy.yml:11-12,28-29` | No selectable scope. Dispatch targets the workflow's fixed named database operation: two Hadith index files, one provider migration, or the video-read policy migration, respectively. | Expected fixed operations, not an empty filter that widens a chosen operation. Treat each dispatch as a production write. |
| `db-reindex-hadiths-search.yml:13-14,48`; `db-vacuum-hadiths.yml:14-15,52` | No selector; a full named index rebuild or `VACUUM ANALYZE` of the named Hadith table. | Large database maintenance, but the exact target is the workflow's name and script. |
| `startup-lab.yml:14-22,98-100` | Baseline variant, five Worker version uploads, without activation. | Yes; sample count is named. It is upload traffic, not a production release. |
| `auto-publish-android-release.yml:24-52`; `publish-android-release-assets.yml:12-20,44,63-78` | The automatic workflow searches eligible recent drafts and dispatches one build-ready tag. The manual asset workflow with blank/default `retry=false` does not publish; its retry path is additionally restricted by ref and source rules. | Explicit automatic operation; omitting retry does not turn into an unrestricted release. |

### Bounded defaults and scope fences

| File and line | What omission does | Is that what the caller would expect? |
| --- | --- | --- |
| `english-content-sync.yml:13-25,42-45`, `expand-held-articles.yml:13-26,45-46`, `generate-written-content.yml:8-22,40-42` | Bounded production work: 10 articles, 10 per content category and 75 Hadith records for English sync; 4 held articles for expansion; 1 new auto-category article for written generation, with Kids selection off for a manual dispatch by default. | Yes. These defaults set the batch and scope in the input descriptions, not an unbounded set. |
| `build-android-release.yml:11-19,113,155-159` | Builds using the configured version when blank; no release asset upload without a tag. | Yes; blank narrows the effect to building. |
| `preview-contrast.yml:46-72,110-116,232-259` | Broken YAML on the audited main. #628 gives manual preview a named base or defaults to `main`, limits the diff to routable pages, and uses the same base commit in the local preview. | Yes after restoration. Empty base does not select every branch or production. |
| `refresh-published-links.yml:20-34,55-56,67-77`; `repair-quran-credit.yml:20-34,61-71,107-120` | Manual defaults are dry run. Link repair defaults its quota budget to 9500, while Quran credit repair scans up to 100 rows. Both require apply mode and explicit confirmation before edits. | Yes. No scope means a bounded plan, not a live rewrite. |
| `backfill-legacy-video-qa.yml:17-25,45-55,100`; `kids-content-empty-unpublish.yml:10-12,45`; `video-master-retention.yml:22-26,48-49` | Manual missing apply/dry-run flags give nonwriting checks. Video master retention applies on the deliberately scheduled event, not a default manual dispatch. | Yes; manual omission does not grant destructive work. |
| `storage-retention.yml:8-22,96-104`; `site-audio-orphan-retention.yml:6-22,92-98`; `delete-cloudinary-orphans.yml:10-22`; `delete-cloudinary-assets.yml:7-20` | Retention defaults to a plan; real deletes require the configured confirmation and scope or writer-pause controls. The Cloudinary workflows require exact asset IDs rather than translating none into all. | Yes; no selectors do not authorize deletion. |
| `youtube-video-privacy.yml:12-26,71-84`; `scripts/jobs/youtube-video-privacy.ts:143-159` | Blank `since` and `ids` produce an error, not a bulk listing or change. Listing since a date is read-only. Changing privacy needs the named ID list and explicit `yes`. | Yes. |
| `hf-video-provider-smoke.yml:7-19,44`; `hf-wan-extended-smoke.yml:13-18,40` | The provider selector defaults to Wan, but an unconfirmed dispatch cannot consume free GPU allowance. | Yes; default selection is not consent for a costly side effect. |
| `db-query.yml:17-26,45-59`; `audit-video-media.yml:8-10,22`; `reconcile-supabase-migration-history.yml:23`; `supabase-restore-seed-data.yml:14-17,29` | Missing SQL cannot choose a statement and write is opt-in. The audit, history reconcile, and seed restore require their explicit manual confirmations; the media audit's separately scheduled trigger is intentional. | Yes. |
| `android-release-signing-preflight.yml:8-12,31,82`; `sign-android-release-tag.yml:8-16,37,44-45` | Signing preflight and the tag job require exact inputs for their manual path. Fallback references do not authorize signing unspecified releases. | Yes. |

A new case belongs in shape 2 when removing a value makes the action larger or less controlled than the caller named. For a production mutator, the test is simple: blank or incomplete scope should produce a plan, no-op, or a clear error. A deliberate bulk mode should say exactly what it will touch before it runs.
