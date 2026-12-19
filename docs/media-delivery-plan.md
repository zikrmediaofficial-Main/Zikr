# Delivery off Cloudinary: what shipped, and the January step

Written 19 December 2026, after the bandwidth warning (15.06 of 17.8 free credits, account restricts
around 25 December).

## What shipped on 19 December

The four long adhan recordings moved from Cloudinary to `public/audio/adhan/`, served by the
deployment. They were 121.9 MB there because of their containers - one uncompressed WAV at 31.0 MB,
three WebM at 27.1-32.3 MB - and 11.2 MB re-encoded at Opus 128k (the WAV to MP3 128k). Waveform
agreement with the originals is 0.9977-0.9993 correlation, 24.8-31.8 dB SNR. Nothing was deleted from
Cloudinary, so reverting is putting four URLs back in `src/lib/audio/curated-library.ts`.

This was chosen over a new service because it needed no token, no DNS and no new failure mode on the
day before a freeze, and because the measurement said the size was the container rather than the
content.

## What did not move, and why

- **The HUD** (`zikr/hud-v2.mp4`, 52.8 MB, 1080x1920, 420.7 s). It has no production reference: no
  service, route or render path names it, and its only appearance is a test fixture for the owned-media
  marker. Moving a file nobody fetches saves nothing, and nothing gets deleted, so it stays until the
  render lane says whether it is dead or merely unreferenced. It re-encodes to about 21 MB at crf 30
  (PSNR 39.1 dB, SSIM 0.968 on a 60 s sample) if it turns out to be live.
- **The 24 remaining live videos and 13 live images.** They are 105.1 MB and 24.4 MB. None is over the
  25 MiB Worker-asset cap, so the repo could hold them, but the images are not files yet - see below.

## The inventory, measured

`scripts/media/plan-media-migration.mjs` walks the repository, HEADs every Cloudinary URL and writes
`media-migration.json`. Current result:

| | count | bytes |
|---|---|---|
| URLs found in source | 144 | - |
| live | 58 | 138.2 MB |
| video | 24 | 105.1 MB |
| image | 13 | 24.4 MB |
| audio | 21 | 8.8 MB |
| dead / fixture | 86 | - |

The 86 dead ones are fixtures and template strings (`demo-cloud`, `other-cloud`, `zikr` as a cloud
name, `v123456` versions). They 404 and must never be migrated: a migration keyed on "every URL in the
repo" would create 86 broken objects and call it progress.

**Rows are the superset.** The database lane's 90 video URLs, 48 thumbnails and 30 media rows include
assets no source file mentions. Pass them in with `--rows rows.json` before planning the January move;
the script accepts a JSON array of URLs or of row objects.

## January: the thumbnail ladder

This is the part that is not a find-and-replace.

`src/lib/images/loader.ts` does not serve stored thumbnails. It rewrites the Cloudinary path at request
time - `f_auto,q_auto,w_<width>` - and `POSTER_CARD_CROP` adds `c_fill,ar_16:9,g_north`. So the 48
thumbnails are transformation variants generated on demand, and they are where the transformation
credits and a large share of the bandwidth go.

The ladder is already defined by the configuration, not by guesswork:
`deviceSizes: [640, 750, 828, 1080, 1280, 1920]` and `imageSizes: [32, 48, 64, 96, 128, 256, 384]` -
thirteen widths. `scripts/build-image-variants.mjs` already builds exactly this ladder for images under
`public/`, with a manifest the loader reads and a contract test that fails when a referenced image has
no variants. The January work is to extend that machinery to images that currently live on Cloudinary:

1. Download each live Cloudinary image once, at its original size, with its provenance recorded.
2. Generate the thirteen widths as WebP (and AVIF if the audit says it pays) into
   `public/media/img/<public id>@<width>.webp`.
3. Add them to `src/lib/images/variant-manifest.json`, keyed by the original Cloudinary URL, so the
   loader can map a stored URL to a local variant.
4. Change `withCloudinaryWidth` to look the URL up in the manifest and return the variant, falling back
   to the original URL when there is no entry - the same degradation rule the local variants already
   use, so a missing variant costs bytes rather than a broken image.
5. Delete nothing on Cloudinary until the pages are proven byte-identical.

Acceptance for that step, in order:

- every image URL the pages emit resolves to a local file, and no request reaches `/_next/image`;
- `scripts/audit-image-cost.mjs` shows zero Worker-bound image URLs on the 17 public routes;
- the variant contract test passes, and a deliberately removed variant fails it;
- a page screenshot before and after, with the same layout.

## The guard, and when it has to change

`assertCloudinaryVideoUrl` throws unless the host is `res.cloudinary.com` and the path is
`/<cloud>/video/upload/`. It exists to stop a queue row turning server-side publishing into an SSRF
fetch, so it is a security boundary and not a string to loosen. It does not need to change for audio or
for thumbnails. It only changes if a **video that is published through the social path** moves, and
then the change is an explicit allowlist of media origins from configuration with Cloudinary still
accepted during the transition - never a removal.

## Verification rule, learned the hard way

The live host answers a bare `curl` with 403 and a Cloudflare block page while the same request with a
browser user-agent returns the real status. During this work a 403 from bot management was nearly read
as a broken path; the real answer was 404. **Any URL check on this zone must send a browser
user-agent**, or it will report the edge's opinion of the client rather than the state of the asset.
