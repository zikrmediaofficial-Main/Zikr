/**
 * Draw and upload the still image a Facebook post or story carries.
 *
 * The pure half - which words, which plate, what the subtitle document says - is
 * src/features/social/services/social-image-card.ts. This half is the file work: crop the plate,
 * lay the scrim over it, draw the text with the repository's own fonts through libass, and put the
 * result on Cloudinary so Meta has an https URL to fetch.
 *
 * libass, not sharp, draws the text. sharp renders SVG through librsvg, and librsvg does not shape
 * Arabic: measured 2027-01-01, a three-line Arabic SVG came out with two glyphs and the rest missing,
 * no joining and no right-to-left order. The film pipeline already draws Arabic through the ffmpeg
 * `ass` filter with public/fonts, so the still uses the same renderer and the same faces.
 *
 * Hand run, which is what the owner asked for before anything is scheduled:
 *   pnpm exec tsx scripts/jobs/social-image.ts --title "..." --body-file /tmp/post.txt \
 *     --kind story --format post --out /tmp/card.jpg
 * Without Cloudinary credentials it writes the file and stops; --upload puts it on the CDN.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";

import {
  buildSocialImageAss,
  buildSocialImageScrimSvg,
  chooseImagePlate,
  SOCIAL_IMAGE_DIMENSIONS,
  socialImageCardText,
  socialImageFooter,
  type BackgroundPlate,
  type PlateChoice,
  type SocialImageCard,
  type SocialImageFormat,
} from "../../src/features/social/services/social-image-card";

export const BACKGROUND_STORE_PATH = "src/features/videos/data/background-store.json";
export const SOCIAL_IMAGE_FONTS_DIR = "public/fonts";
export const SOCIAL_IMAGE_FOLDER = "zikr/social";

/**
 * Meta accepts a photo up to 10MB. This is well under it: a 1080x1350 JPEG at quality 3 is about
 * 150KB, and a file that size is also the one Meta's own guidance says renders without pixelation.
 */
export const SOCIAL_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

type StoreFile = { plates?: Array<Record<string, unknown>> };

/** The store's plates, in the shape the card chooser reads. Throws rather than rendering without them. */
export function loadBackgroundPlates(repoRoot = process.cwd()): BackgroundPlate[] {
  const file = path.join(repoRoot, BACKGROUND_STORE_PATH);
  if (!existsSync(file)) throw new Error("The background store is missing: " + BACKGROUND_STORE_PATH);
  const parsed = JSON.parse(readFileSync(file, "utf8")) as StoreFile;
  const plates = Array.isArray(parsed.plates) ? parsed.plates : [];
  const usable = plates
    .map((row) => ({
      id: String(row.id ?? ""),
      path: String(row.path ?? ""),
      topic: String(row.topic ?? ""),
      family: String(row.family ?? ""),
      licence: String(row.licence ?? ""),
    }))
    .filter((plate) => plate.path && existsSync(path.join(repoRoot, plate.path)));
  if (usable.length === 0) throw new Error("The background store holds no plate that exists on disk.");
  return usable;
}

/** A stable public id: the same automation key always uploads to the same name, so a retry overwrites nothing. */
export function socialImagePublicId(automationKey: string, format: SocialImageFormat): string {
  const digest = createHash("sha256").update(automationKey + ":" + format).digest("hex").slice(0, 24);
  return "zikr-" + format + "-" + digest;
}

export type RenderedCard = {
  path: string;
  bytes: number;
  format: SocialImageFormat;
  width: number;
  height: number;
  card: SocialImageCard;
  plate: PlateChoice;
};

/**
 * Draw one card. The plate is cropped to the format, the scrim goes over it, and the subtitle
 * document is burned in as a single frame, so what Meta receives is a plain JPEG with no video in it.
 */
export async function renderSocialImageCard(input: {
  format: SocialImageFormat;
  card: SocialImageCard;
  plate: PlateChoice;
  outPath: string;
  repoRoot?: string;
  fontsDir?: string;
}): Promise<RenderedCard> {
  const repoRoot = input.repoRoot ?? process.cwd();
  const fontsDir = input.fontsDir ?? path.join(repoRoot, SOCIAL_IMAGE_FONTS_DIR);
  if (!existsSync(fontsDir)) {
    throw new Error("The caption fonts are missing from " + fontsDir + "; an Arabic card cannot be drawn without them.");
  }
  const platePath = path.join(repoRoot, input.plate.plate.path);
  if (!existsSync(platePath)) throw new Error("The chosen plate is not on disk: " + input.plate.plate.path);
  const { width, height } = SOCIAL_IMAGE_DIMENSIONS[input.format];
  const work = mkdtempSync(path.join(tmpdir(), "zikr-social-image-"));
  const outPath = input.outPath;
  mkdirSync(path.dirname(outPath), { recursive: true });

  const base = await sharp(platePath)
    .resize(width, height, { fit: "cover", position: "centre" })
    .modulate({ brightness: 0.96, saturation: 0.95 })
    .toBuffer();
  const scrim = Buffer.from(buildSocialImageScrimSvg(input.format));
  const composed = await sharp(base).composite([{ input: scrim, top: 0, left: 0 }]).png().toBuffer();
  const composedPath = path.join(work, "card-bg.png");
  writeFileSync(composedPath, composed);

  const assPath = path.join(work, "card.ass");
  writeFileSync(assPath, buildSocialImageAss(input.card, input.format), "utf8");

  try {
    execFileSync(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-loop", "1", "-i", composedPath,
        "-vf", "ass=" + assPath + ":fontsdir=" + fontsDir,
        "-frames:v", "1",
        "-q:v", "3",
        outPath,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString().slice(0, 400) ?? "";
    throw new Error("The card could not be drawn (ffmpeg/libass): " + (stderr || String(error)));
  }

  const bytes = statSync(outPath).size;
  if (bytes === 0) throw new Error("The card was written empty: " + outPath);
  if (bytes > SOCIAL_IMAGE_MAX_BYTES) {
    throw new Error("The card is " + bytes + " bytes, over the " + SOCIAL_IMAGE_MAX_BYTES + "-byte ceiling Meta's photo endpoint accepts.");
  }
  return { path: outPath, bytes, format: input.format, width, height, card: input.card, plate: input.plate };
}

type CloudinaryUsage = { credits?: { usage: number; limit: number }; storage?: { usage: number; limit: number } };

/**
 * The free-tier ceiling, read from the account rather than assumed. The store's own rule is that an
 * upload that would cross the allowance is refused before it happens; a daily card is small, but the
 * account is shared with every film, so the check is the same one.
 */
export async function assertCloudinaryHeadroom(input: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  batchBytes: number;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const doFetch = input.fetchImpl ?? fetch;
  const authorization = "Basic " + Buffer.from(input.apiKey + ":" + input.apiSecret).toString("base64");
  const response = await doFetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(input.cloudName) + "/usage", {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("Cloudinary usage could not be read (HTTP " + response.status + "); refusing to upload blind.");
  const usage = (await response.json().catch(() => ({}))) as CloudinaryUsage;
  if (usage.credits && usage.credits.usage >= usage.credits.limit) {
    throw new Error("Cloudinary credits are spent (" + usage.credits.usage + "/" + usage.credits.limit + "); no image was uploaded.");
  }
  if (usage.storage && usage.storage.usage + input.batchBytes > usage.storage.limit) {
    throw new Error("Cloudinary storage is full (" + usage.storage.usage + "+" + input.batchBytes + ">" + usage.storage.limit + "); no image was uploaded.");
  }
}

export type UploadedCard = { secureUrl: string; publicId: string; bytes: number };

/** Signed upload of the drawn file. The secret never leaves this process. */
export async function uploadSocialImage(input: {
  filePath: string;
  publicId: string;
  folder?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<UploadedCard> {
  const env = input.env ?? process.env;
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) throw new Error("Cloudinary is not configured for social images.");
  const bytes = statSync(input.filePath).size;
  const doFetch = input.fetchImpl ?? fetch;
  await assertCloudinaryHeadroom({ cloudName, apiKey, apiSecret, batchBytes: bytes, fetchImpl: doFetch });

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = input.folder ?? SOCIAL_IMAGE_FOLDER;
  const signed: Record<string, string> = {
    folder,
    invalidate: "true",
    overwrite: "false",
    public_id: input.publicId,
    timestamp: String(timestamp),
  };
  const toSign = Object.keys(signed).sort().map((key) => key + "=" + signed[key]).join("&");
  const signature = createHash("sha1").update(toSign + apiSecret).digest("hex");

  const form = new FormData();
  form.append("file", new Blob([readFileSync(input.filePath)], { type: "image/jpeg" }), path.basename(input.filePath));
  for (const [key, value] of Object.entries(signed)) form.append(key, value);
  form.append("api_key", apiKey);
  form.append("signature", signature);

  const response = await doFetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloudName) + "/image/upload", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { secure_url?: string; public_id?: string; error?: { message?: string } };
  if (!response.ok || !payload.secure_url) {
    throw new Error("Cloudinary refused the image (HTTP " + response.status + "): " + String(payload.error?.message ?? "").slice(0, 200));
  }
  return { secureUrl: payload.secure_url, publicId: payload.public_id ?? input.publicId, bytes };
}

export type SocialImageResult = UploadedCard & {
  format: SocialImageFormat;
  width: number;
  height: number;
  plate: { id: string; path: string; topic: string; family: string; reason: PlateChoice["reason"]; subject: string | null; matchedWord: string | null };
};

/**
 * The whole job in one call: choose, draw, upload, and hand back the record of what was drawn from
 * what. The record is what makes the pairing checkable later - the row keeps it, so "the image
 * relates to the text" is a fact with a plate id and the word that chose it, not a claim.
 */
export async function buildSocialImage(input: {
  title: string;
  body: string;
  kind?: string | null;
  kicker?: string | null;
  /** The corpus row's own reference. A verse label on the card is checked against it, never trusted. */
  reference?: string | null;
  seed: string;
  format: SocialImageFormat;
  siteUrl?: string | null;
  outDir: string;
  publicId: string;
  plates?: BackgroundPlate[];
  repoRoot?: string;
  upload?: boolean;
  env?: NodeJS.ProcessEnv;
}): Promise<SocialImageResult> {
  const plates = input.plates ?? loadBackgroundPlates(input.repoRoot ?? process.cwd());
  const card = socialImageCardText({
    title: input.title,
    body: input.body,
    kicker: input.kicker ?? null,
    footer: socialImageFooter(input.siteUrl ?? process.env.NEXT_PUBLIC_SITE_URL),
    format: input.format,
    reference: input.reference ?? null,
  });
  const plate = chooseImagePlate({ text: [input.title, input.body].join("\n"), kind: input.kind ?? null, plates, seed: input.seed });
  if (!plate) throw new Error("The background store holds no plate to draw on.");
  const outPath = path.join(input.outDir, input.publicId + ".jpg");
  const rendered = await renderSocialImageCard({ format: input.format, card, plate, outPath, repoRoot: input.repoRoot });
  if (input.upload === false) {
    return {
      secureUrl: "file://" + rendered.path,
      publicId: input.publicId,
      bytes: rendered.bytes,
      format: input.format,
      width: rendered.width,
      height: rendered.height,
      plate: { ...plate.plate, reason: plate.reason, subject: plate.subject, matchedWord: plate.matchedWord },
    };
  }
  const uploaded = await uploadSocialImage({ filePath: rendered.path, publicId: input.publicId, env: input.env });
  return {
    ...uploaded,
    format: input.format,
    width: rendered.width,
    height: rendered.height,
    plate: { ...plate.plate, reason: plate.reason, subject: plate.subject, matchedWord: plate.matchedWord },
  };
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

if (process.argv[1] && /social-image\.ts$/.test(process.argv[1])) {
  const title = argValue("--title") ?? "";
  const bodyFile = argValue("--body-file");
  const body = bodyFile ? readFileSync(bodyFile, "utf8") : (argValue("--body") ?? "");
  const format = (argValue("--format") === "story" ? "story" : "post") as SocialImageFormat;
  const out = argValue("--out") ?? "/tmp/zikr-social-card.jpg";
  const upload = process.argv.includes("--upload");
  buildSocialImage({
    title,
    body,
    kind: argValue("--kind") ?? null,
    kicker: argValue("--kicker") ?? null,
    reference: argValue("--reference") ?? null,
    seed: argValue("--seed") ?? title,
    format,
    outDir: path.dirname(out),
    publicId: path.basename(out).replace(/\.jpg$/, ""),
    upload,
  })
    .then((result) => {
      console.log("[social-image]", JSON.stringify(result));
    })
    .catch((error) => {
      console.error("[social-image] failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
