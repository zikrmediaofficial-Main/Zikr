import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { getPublishedVideoSlugs, getVideoBySlug } from '@/features/videos/services/videos';
import { ServiceError } from '@/lib/types/common';
import { readVideoContentKind } from '@/features/videos/services/video-content-kind';
import { readRequestLocaleSlot } from '@/lib/i18n/locale-slot';
import { t } from "@/lib/i18n/messages";
import { selectRenderableVideoSlugs } from '@/features/videos/services/prerenderable-video-slugs';
import { isTrustedGeneratedMediaUrl } from '@/features/videos/services/video-media-contract';
import { masterAnswers, resolveMasterUrl } from '@/features/videos/services/master-playback';
import { platformPlayback, readFacebookTarget } from '@/features/videos/services/platform-playback';
import { readFailureMark, skipPrerenderWhenReadFailed } from '@/lib/data/prerender-safety';
import { VideoLikeButton } from '@/features/videos/components/video-like-button';
import { pageMetadata } from '@/lib/site';
import { RelatedContent } from "@/components/content/related-content";
import { VideoRightsDisclosure, readVideoRecitation } from "@/components/video/video-rights-disclosure";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";

// The listing at /videos shares this segment, so a force-dynamic here made it render on every
// request too - measured 1.0-1.4s per view - while the listing itself exports revalidate = 300
// and reads everything through force-cache. Removed, the build prints ○ /videos 5m 1y.
// This page stays dynamic without it: it declares no static params, so there is nothing to
// prerender, and getVideoBySlug keeps its no-store read.

const loadVideo = cache((slug: string) => getVideoBySlug(slug));

/**
 * The read, with its one honest failure caught instead of thrown.
 *
 * getVideoBySlug throws ServiceError("VIDEO_UNAVAILABLE") when the database does not answer and the
 * D1 table mirror has nothing for this slug. That throw is correct - it is the difference between
 * "no such film" and "we could not ask" - but it was reaching the route, and a throw out of
 * generateMetadata or the page renders the 500 page. On 22 December every film page in both locales
 * answered 500 for exactly that reason.
 *
 * So the boundary is here: a missing film stays a 404 (notFound below), and a read that failed
 * renders the same unavailable card the hub renders, which the Worker refuses to store because it
 * carries data-zikr-unavailable.
 */
type VideoRead =
  | { kind: "video"; video: Awaited<ReturnType<typeof getVideoBySlug>> }
  | { kind: "unavailable"; message: string };

async function readVideo(slug: string): Promise<VideoRead> {
  try {
    return { kind: "video", video: await loadVideo(slug) };
  } catch (error) {
    if (error instanceof ServiceError) {
      console.warn(`[videos] /videos/${slug} could not be read: ${error.message}`);
      return { kind: "unavailable", message: error.message };
    }
    throw error;
  }
}

// The slugs that exist, so this route is prerendered for them. Without generateStaticParams the
// route is purely dynamic, and on a dynamic route inside a segment with a loading.tsx the shell is
// flushed with a 200 before generateMetadata resolves - measured on 20 December: a slug that does
// not exist answered 200, while /hadith/bukhari/999999 answered 404 because that route declares its
// params. Verify a 404 by fetching the URL; reading the throw proves nothing.
//
// A read that fails at build returns no params rather than freezing a fallback into the output.
// Prerendered, not rendered per request - and this line is what makes that true.
//
// generateStaticParams alone was not enough: the page's own data read is a no-store fetch, and Next
// abandons static generation for a route whose render performs one, discarding the params with the
// route. The build printed ƒ for this route and said why in its own words ("couldn't be rendered
// statically because it used no-store fetch"). A dynamic route inside a segment with loading.tsx
// flushes the 200 shell before generateMetadata resolves, which is why an unknown slug answered 200
// with the throw already in place.
//
// force-static is the pattern the companion and hadith detail routes already use, and it is what
// turns the no-store read into a build-time read. dynamicParams stays at its default, so a slug
// published after the build still renders on demand - and its metadata throw lands before the
// response starts, so it answers 404 rather than 200.
export const dynamic = "force-static";

export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await getPublishedVideoSlugs();
  // A published slug is not automatically a page: the detail read applies three rules the slug
  // list does not (the audience check, isPubliclyRenderableVideo, and the Kids fallback), and a
  // slug it refuses must not be prerendered. On 2026-12-20 seven published slugs were in the list,
  // the build prerendered /en/videos/<slug> for each, the render called notFound(), and Next wrote
  // the refusal into the asset layer - 21 documents that would have served a frozen 404 until the
  // next deploy. The guard before the upload refused it. Prerendering the slugs that resolve keeps
  // the refusal out of the output without giving up the prerender.
  const { slugs, refused } = await selectRenderableVideoSlugs(params, (slug) => getVideoBySlug(slug));
  if (refused.length) {
    console.warn(
      `[prerender] /videos/[slug]: ${refused.length} of ${params.length} published slug(s) do not render, so they are not prerendered and will answer on demand: ${refused.slice(0, 12).join(", ")}${refused.length > 12 ? ", ..." : ""}`,
    );
  }
  // Checked after the detail reads as well: a read that failed anywhere in this route is not a
  // refusal, and it drops the whole route rather than baking the pages it could not see.
  return skipPrerenderWhenReadFailed("/videos/[slug]", mark, slugs);
}

// A film we host: /videos/<file>.mp4, named by an entry in local-films.json.
const SITE_FILM_PATH = /^\/videos\/[A-Za-z0-9._-]+\.mp4$/;

type VideoDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: VideoDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const read = await readVideo(slug);
  if (read.kind === "unavailable") {
    // The status is already set by the time metadata streams, so this cannot be a 503. What it can
    // do is stop the page from being indexed as a film and stop the throw: the page below renders
    // the unavailable card.
    return pageMetadata({
      title: "الفيديو غير متاح مؤقتًا",
      description: "تعذر تحميل هذا الفيديو الآن. حاول مرة أخرى بعد قليل.",
      path: `/videos/${slug}`,
      noindex: true,
    });
  }
  const video = read.video;
  if (!video) {
    // A video that is not public must answer 404, not 200 with a "not found" card: a 200
    // tells a crawler and every link checker that the URL is a real page. This throw lives
    // in generateMetadata because metadata resolves before the response starts streaming;
    // the page component below still renders the inline state instead of throwing, because
    // a notFound() thrown after streaming begins cannot change the status code.
    notFound();
  }

  return pageMetadata({
    title: video.title,
    description: video.description ?? 'فيديو إسلامي من منصة ذِكر.',
    path: `/videos/${video.slug}`,
    // Embedded/republished video detail screens are not used as primary SEO
    // landing pages unless they contain substantial original editorial text.
    // The videos hub remains public while these detail URLs stay out of the
    // monetized search inventory.
    noindex: true,
    images: video.thumbnailUrl ? [video.thumbnailUrl] : undefined,
  });
}

/**
 * The English title, taken from the row rather than derived from the slug.
 *
 * The English route is a generated mirror: it inherits this page's metadata, which is Arabic, and
 * then replaces the title with a name built from the slug. A film slug is opaque
 * (zikr-036baaef-960d-4437-8b7d-ef418f4e91cc), so that derivation produced the single word
 * "Video" for every film - measured on 5b890abe at /en/videos/<slug> in the tab and the share card.
 * The wrapper now asks this page for the row's English title first.
 *
 * A row with no English title returns undefined on purpose: that is a real gap, it is named by
 * scripts/checks/videos-without-english-title.mjs, and it is backfilled rather than filled with a
 * section label.
 */
export async function englishTitle({ params }: VideoDetailPageProps): Promise<string | undefined> {
  const { slug } = await params;
  const read = await readVideo(slug);
  if (read.kind !== "video" || !read.video) return undefined;
  return read.video.titleEn;
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${rest}`;
}

export default async function VideoDetailPage({ params }: VideoDetailPageProps) {
  const { slug } = await params;
  const read = await readVideo(slug);
  if (read.kind === "unavailable") {
    // The English route renders this page through withEnglishLocale, so the card's words follow the
    // request's locale. They used to be Arabic literals, which made an English page apologise in Arabic -
    // measured in a browser on 22 December: the card rendered, was legible, and was in the wrong language.
    const unavailableLocale = readRequestLocaleSlot() === "en" ? "en" : "ar";
    return (
      <Container className="py-16">
        <Card data-zikr-unavailable className="space-y-4 p-8 text-center">
          <h1 className="text-xl font-bold text-brand-gold">{t(unavailableLocale, "videos.detail.unavailable.title")}</h1>
          <p className="text-sm leading-6 text-brand-cream/70">
            {t(unavailableLocale, "videos.detail.unavailable.body")}
          </p>
          <Link href="/videos" className="inline-block text-sm font-semibold text-brand-gold underline">
            {t(unavailableLocale, "videos.detail.unavailable.back")}
          </Link>
        </Card>
      </Container>
    );
  }
  const video = read.video;
  if (!video) {
    // A page that is not there must answer 404, not 200 with a not-found card. This rendered the
    // card instead, on the theory that generateMetadata's notFound() had already set the status -
    // and it had not: every missing slug, and every film hidden by metadata.siteHidden, answered
    // 200. Measured on 20 December: a slug that does not exist at all returned 200 with the
    // not-found card, and so did ten hidden films. A 200 tells a crawler and every link checker
    // that the URL is real, so this throws here, before the page has produced any output.
    notFound();
  }

  const directVideoCandidate =
    typeof video.metadata?.generatedVideoUrl === "string"
      ? video.metadata.generatedVideoUrl
      : typeof video.metadata?.videoUrl === "string"
        ? video.metadata.videoUrl
        : typeof video.metadata?.video_url === "string"
          ? video.metadata.video_url
          : typeof video.metadata?.sourceVideoUrl === "string"
            ? video.metadata.sourceVideoUrl
            : null;
  let directVideoUrl: string | null = null;
  if (directVideoCandidate) {
    const candidate = directVideoCandidate.trim();
    const internalGenerated = video.metadata?.generator === "zikr_internal_video_factory";
    if (SITE_FILM_PATH.test(candidate)) {
      // Our own copy, deployed with the site. A generated film may point here: its master used
      // to have to be Cloudinary, which kept every view on a metered delivery account. The
      // allowlist is a committed manifest, so a row cannot name a file the build does not carry.
      directVideoUrl = candidate;
    } else {
      try {
        const parsed = new URL(candidate);
        if (
          parsed.protocol === "https:" &&
          (!internalGenerated || isTrustedGeneratedMediaUrl(parsed))
        ) {
          directVideoUrl = parsed.toString();
        }
      } catch {
        directVideoUrl = null;
      }
    }
  }
  // A film whose platform copy will not play is served from our own master instead, while the
  // platform link stays on the page. The row keeps its youtube_id: the marker changes what this
  // page plays, not what the row records or what the channel shows.
  // The marker is a claim, not a fact: a marked row whose master does not answer falls back to
  // the embed rather than serving a player that cannot load.
  // The platform is the truth. A film that is on a platform is played from the platform even when our own
  // master is the better file - the owner's instruction is that the site displays films from the platforms,
  // and a rule that prefers ours is exactly the rule he told us to stop making. Our master is the fallback
  // for a film that is not on a platform yet, and playbackSource = "master" survives only as a person's
  // explicit override of that default.
  const masterUrl = directVideoUrl ? resolveMasterUrl(directVideoUrl) : null;
  const masterPlayable = masterUrl !== null && (await masterAnswers(masterUrl));
  // The id is read through the narrowing helper rather than passed straight from untyped metadata: the
  // Facebook player builds a URL out of it, and a value that is not a string has no business there.
  const facebookTarget = readFacebookTarget(video.metadata);
  // The kind travels with the id: the player builds a different URL for a post than for a video,
  // and readFacebookTarget has already narrowed it to one of the two or null.
  const platform = platformPlayback(video.youtubeId, facebookTarget.id, facebookTarget.kind);
  const overridesToMaster = video.metadata?.playbackSource === "master";
  const showsMaster = masterPlayable && (overridesToMaster || !platform);
  const publicCaption = typeof video.metadata?.caption === 'string' ? video.metadata.caption : null;
  // What kind of card this is, so a reflection does not read like a recitation. Null when the row
  // carries no kind, and the shell then renders no badge at all.
  const contentKind = readVideoContentKind(video.metadata);
  // The English route renders this same page through withEnglishLocale, so the label follows the
  // request's locale rather than the Arabic tree's default.
  const contentKindLabel = contentKind ? (readRequestLocaleSlot() === 'en' ? contentKind.labelEn : contentKind.labelAr) : null;

  const facts = [
    "مقطع مرئي",
    `${video.views.toLocaleString("ar-EG")} مشاهدة`,
    ...(video.duration ? [formatDuration(video.duration)] : []),
  ];

  return (
    <DetailShell
      groupId="listen"
      sectionHref="/videos"
      sectionLabel="الفيديوهات"
      eyebrow={contentKindLabel}
      title={video.title}
      facts={facts}
    >
      <div className="space-y-8">
        {platform && !showsMaster ? (
          <div className="aspect-video w-full overflow-hidden rounded-2xl border border-brand-gold/25 bg-black">
            <iframe
              width="100%"
              height="100%"
              src={platform.embedUrl}
              title={video.title}
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : directVideoUrl ? (
          <div className="aspect-video w-full overflow-hidden rounded-2xl border border-brand-gold/25 bg-black">
            <video
              className="h-full w-full object-contain"
              controls
              playsInline
              preload="metadata"
              poster={video.thumbnailUrl || undefined}
              src={directVideoUrl}
            >
              متصفحك لا يدعم تشغيل الفيديو.
            </video>
          </div>
        ) : null}

        {showsMaster && platform ? (
          // The film is playing from our master (a person overrode it, or the platform copy would not play),
          // and the platform is still where people watch it - so the link stays on the page.
          <div className="flex justify-center">
            <a
              href={platform.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-brand-gold/30 px-3 py-2 text-sm text-brand-emeraldDeep/80 transition hover:bg-brand-gold/10"
            >
              {platform.platform === "facebook" ? "شاهد على فيسبوك" : "شاهد على يوتيوب"}
            </a>
          </div>
        ) : null}

        <div className="flex justify-center">
          <VideoLikeButton videoId={video.id} />
        </div>

        <DetailCard className="space-y-4">
          {video.description ? (
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#8a6828]">الوصف</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{video.description}</p>
            </div>
          ) : null}
          {publicCaption && publicCaption !== video.description ? (
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#8a6828]">الكابشن</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{publicCaption}</p>
            </div>
          ) : null}
          {!video.description && !publicCaption ? (
            <p className="text-sm leading-7 text-brand-emeraldDeep/60">
              لا يوجد وصف منشور لهذا المقطع بعد.
            </p>
          ) : null}
        </DetailCard>

        <VideoRightsDisclosure tone="light" recitation={readVideoRecitation(video.metadata)} />
        <RelatedContent type="video" slug={video.slug} isEnglish={false} tone="light" />
      </div>
    </DetailShell>
  );
}
