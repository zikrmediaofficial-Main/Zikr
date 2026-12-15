import manifest from "./variant-manifest.json";

/**
 * The image loader for the whole site, so that no image request becomes a Worker invocation.
 *
 * The default Next loader sends every image to /_next/image, which encodes it inside the Worker:
 * 8,499 requests on 13 Dec, second only to /auth/login, and an AVIF encode is an order of
 * magnitude over the 10ms CPU allowance. The zone does not cache Worker responses, so each of
 * those is a billed invocation that can also fail on resources - the shape the Worker reports at a
 * quarter of its request allowance.
 *
 * Rules, in order:
 *  - a provider that already transforms (Cloudinary) gets the width in its own URL, so the CDN
 *    does the work and the Worker does none;
 *  - a provider that ships fixed sizes (YouTube thumbnails) is passed through untouched;
 *  - Supabase storage objects are passed through: the free plan has no transform endpoint, and a
 *    pass-through still costs no invocation;
 *  - a local asset uses the nearest prebuilt variant that is not wider than the slot, and falls
 *    back to the original file when the manifest has no entry. It never invents a path: a variant
 *    that does not exist would be a broken image, which is worse than a larger one.
 *
 * The loud failure lives in scripts/build-image-variants.mjs, not here: a loader that throws at
 * render time breaks a page for a reader, and a build that fails is the place to stop.
 */

type VariantEntry = { widths: number[]; width: number | null; height: number | null };
const VARIANTS = manifest as Record<string, VariantEntry>;

const CLOUDINARY = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\//;
const YOUTUBE = /^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi\/([\w-]+)\/([a-z0-9]+)\.(jpg|webp|png)$/i;
const YT_AVATAR = /^https:\/\/yt3\.ggpht\.com\//;
const SUPABASE = /^https:\/\/[a-z0-9-]+\.supabase\.co\//;

/**
 * YouTube's thumbnails are name-based variants of one image, not URLs with a size parameter:
 * default 120x90, mqdefault 320x180, hqdefault 480x360, sddefault 640x480, maxresdefault 1280x720.
 * Passing the URL through untouched - the first version of this file did - serves whichever name
 * the data happened to carry, which is usually maxresdefault: the largest file for the smallest
 * slot. The nearest name at or above the slot costs nothing and needs no transform from anyone.
 */
const YOUTUBE_SIZES: ReadonlyArray<{ name: string; width: number }> = [
  { name: "default", width: 120 },
  { name: "mqdefault", width: 320 },
  { name: "hqdefault", width: 480 },
  { name: "sddefault", width: 640 },
  { name: "maxresdefault", width: 1280 },
];

function youtubeNameFor(width: number): string {
  const fit = YOUTUBE_SIZES.find((size) => size.width >= width);
  return (fit ?? YOUTUBE_SIZES[YOUTUBE_SIZES.length - 1]).name;
}

/** Channel avatars carry their size as a `=sNNN` suffix; rewriting it is the whole transform. */
function withAvatarSize(src: string, width: number): string {
  const rounded = Math.min(1024, Math.max(48, Math.round(width)));
  return /=s\d+/.test(src) ? src.replace(/=s\d+/, `=s${rounded}`) : src;
}

function withCloudinaryWidth(src: string, width: number): string {
  if (/\/upload\/(?:w_\d+|f_auto|q_auto)/.test(src)) return src;
  return src.replace("/upload/", `/upload/f_auto,q_auto,w_${width}/`);
}

export default function imageLoader({
  src,
  width,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  if (!src) return src;
  if (src.startsWith("data:") || src.startsWith("blob:")) return src;
  if (CLOUDINARY.test(src)) return withCloudinaryWidth(src, width);
  const youtube = YOUTUBE.exec(src);
  if (youtube) {
    const [, id, current, extension] = youtube;
    const name = youtubeNameFor(width);
    return name === current ? src : `https://i.ytimg.com/vi/${id}/${name}.${extension}`;
  }
  if (YT_AVATAR.test(src)) return withAvatarSize(src, width);
  if (SUPABASE.test(src)) return src;
  if (/^https?:\/\//.test(src)) return src;

  const entry = VARIANTS[src];
  if (!entry || !entry.widths.length) return src;

  const notWider = entry.widths.filter((candidate) => candidate <= width).sort((a, b) => a - b);
  const chosen = notWider.length ? notWider[notWider.length - 1] : entry.widths[0];
  const withoutExtension = src.replace(/\.[^./]+$/, "");
  return `/image-variants${withoutExtension}-${chosen}.webp`;
}
