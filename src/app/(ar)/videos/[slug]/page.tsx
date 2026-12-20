import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { getVideoBySlug } from '@/features/videos/services/videos';
import { masterAnswers } from '@/features/videos/services/master-playback';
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

// A film we host: /videos/<file>.mp4, named by an entry in local-films.json.
const SITE_FILM_PATH = /^\/videos\/[A-Za-z0-9._-]+\.mp4$/;

type VideoDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: VideoDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const video = await loadVideo(slug);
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

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${rest}`;
}

export default async function VideoDetailPage({ params }: VideoDetailPageProps) {
  const { slug } = await params;
  const video = await loadVideo(slug);
  if (!video) {
    return (
      <div className="min-h-screen bg-[#fbf7ef] text-brand-emeraldDeep">
        <Container className="max-w-3xl py-20">
          <DetailCard className="space-y-4 text-center">
            <h1
              className="text-2xl font-bold text-[#8a6828]"
              style={{ fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
            >
              الفيديو غير موجود
            </h1>
            <p className="leading-7 text-brand-emeraldDeep/70">
              ربما حُذف الفيديو أو لم يعد متاحًا للعامة. يمكنك العودة إلى مكتبة الفيديوهات.
            </p>
            <p>
              <Link
                href="/videos"
                className="inline-flex rounded-full border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-[#8a6828] hover:bg-brand-gold/10"
              >
                العودة إلى الفيديوهات
              </Link>
            </p>
          </DetailCard>
        </Container>
      </div>
    );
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
          (!internalGenerated || parsed.hostname === "res.cloudinary.com")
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
  const prefersMasterPlayback =
    video.metadata?.playbackSource === "master" &&
    Boolean(directVideoUrl) &&
    (await masterAnswers(
      (directVideoUrl as string).startsWith("/")
        ? new URL(directVideoUrl as string, process.env.NEXT_PUBLIC_SITE_URL ?? "https://zikrmediaofficial.dpdns.org").toString()
        : (directVideoUrl as string),
    ));
  const publicCaption = typeof video.metadata?.caption === 'string' ? video.metadata.caption : null;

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
      title={video.title}
      facts={facts}
    >
      <div className="space-y-8">
        {video.youtubeId && !prefersMasterPlayback ? (
          <div className="aspect-video w-full overflow-hidden rounded-2xl border border-brand-gold/25 bg-black">
            <iframe
              width="100%"
              height="100%"
              src={`https://www.youtube.com/embed/${video.youtubeId}`}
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

        {prefersMasterPlayback && video.youtubeId ? (
          <div className="flex justify-center">
            <a
              href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-brand-gold/30 px-3 py-2 text-sm text-brand-emeraldDeep/80 transition hover:bg-brand-gold/10"
            >
              شاهد على يوتيوب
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
