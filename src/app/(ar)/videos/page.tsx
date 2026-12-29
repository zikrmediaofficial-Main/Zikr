import { t } from "@/lib/i18n/messages";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { hookFramePoster, youtubeThumbnailFor } from "@/features/videos/services/video-media-url";
import { isYoutubeVideoUnavailable } from "@/features/videos/data/unavailable-youtube-ids";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/section-header";
import { getInternalGeneratedVideosListing } from "@/features/videos/services/videos";
import { getYoutubeChannelFeed } from "@/features/videos/integrations/youtube";
import { YoutubeFeedCard } from "@/features/videos/components/youtube-feed-card";
import { getFacebookPublicProfile } from "@/features/social/services/facebook-credentials";
import { getFacebookPublishedPosts } from "@/features/social/services/facebook-public-posts";
import { getServerEnv } from "@/lib/env";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { getChromeSettings } from "@/features/site-content/services/site-content";
import { OFFICIAL_TIKTOK_URL } from "@/features/social/services/official-channels";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    // Not the heading's string: the heading says "ZIKR Videos & Social Channels" and the
    // title template appends "| ZIKR", which put the brand in the tab twice.
    title: t(locale, "videos.page.meta-title"),
    description: t(locale, "videos.page.watch-zikr-videos-and-the-latest-videos-fr"),
    path: "/videos",
  });
}

// The block renders from youtube_feed_cache and the feed refresh runs after the
// response, so the page itself is cacheable: a new upload shows up within one
// revalidation window instead of costing every visitor a Supabase round trip.
export const revalidate = 300;

function formatDate(value?: string | null): string {
  if (!value) return "";
  try { return new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(new Date(value)); }
  catch { return ""; }
}

function resolveFacebookPageUrl(profileUrl: string | null, pageIdValue: string | undefined): string | null {
  if (profileUrl) {
    try {
      const parsed = new URL(profileUrl);
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === "https:" &&
        (host === "facebook.com" || host.endsWith(".facebook.com")) &&
        !parsed.username &&
        !parsed.password
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall back to the separately configured Page identifier.
    }
  }
  const pageId = pageIdValue?.trim() ?? "";
  return /^[A-Za-z0-9._-]{5,128}$/.test(pageId)
    ? "https://www.facebook.com/" + encodeURIComponent(pageId)
    : null;
}


function resolveOfficialSocialUrl(value: string | null | undefined, allowedHosts: readonly string[]): string | null {
  if (!value?.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      allowedHosts.some((allowed) => host === allowed || host.endsWith("." + allowed))
    ) return parsed.toString();
  } catch {
    // Ignore malformed external URLs rather than rendering untrusted destinations.
  }
  return null;
}

export default async function VideosPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const [videoListing, youtubeFeed, facebookProfile, facebookPosts, socialSettings] = await Promise.all([
    getInternalGeneratedVideosListing(60, { cacheable: true }),
    getYoutubeChannelFeed(24),
    getFacebookPublicProfile({ cacheable: true }),
    getFacebookPublishedPosts(6, { cacheable: true }),
    // The shell already reads social with the rest of the chrome; share that statement
    // rather than asking the same row again on this page.
    getChromeSettings().then((chrome) => chrome.social ?? null),
  ]);
  // A failed read is not an empty catalogue. Rendering "0 videos" on a failed request tells the
  // reader the site has no videos, which is a claim about the content rather than about the
  // database, and it is the kind of sentence a visitor believes.
  const { videos, unavailable: videosUnavailable } = videoListing;
  // A build that could not read the videos table must not freeze that failure into the page.
  //
  // This route is prerendered at build and written to the asset layer, and the incremental cache
  // it is read from is the static one, which cannot refresh an entry inside a deployment
  // (open-next.config.ts). So the "unavailable" branch, when the build's read failed, becomes a
  // file served until the next deploy: measured on 22 December, the Arabic hub answered with that
  // card from 00:21Z while the Worker, which reaches the D1 table mirror, held the list, and the
  // English mirror (dynamic, so rendered at the Worker) served 59 videos at the same moment. The
  // Worker rule that refuses to store a failure render does not cover this: it governs the page
  // cache, not a prerendered asset.
  //
  // Opting out of the prerender on the failure branch is the decision the read deserves, and it is
  // the rule skipPrerenderWhenReadFailed applies to a route with params: a failed read means the
  // page renders on demand, at the Worker, where the read succeeds.
  if (videosUnavailable) await connection();
  const facebookPageUrl = resolveFacebookPageUrl(
    facebookProfile?.pageUrl ?? socialSettings?.facebookPageUrl ?? null,
    getServerEnv().FACEBOOK_PAGE_ID,
  );
  const instagramUrl = resolveOfficialSocialUrl(socialSettings?.instagramUrl, ["instagram.com"]);
  const xUrl = resolveOfficialSocialUrl(socialSettings?.xUrl ?? socialSettings?.twitterUrl, ["x.com", "twitter.com"]);
  const youtubeChannelUrl = youtubeFeed.channel?.pageUrl
    ?? resolveOfficialSocialUrl(socialSettings?.youtubeChannelUrl, ["youtube.com", "youtu.be"])
    ?? (youtubeFeed.channelId ? "https://www.youtube.com/channel/" + encodeURIComponent(youtubeFeed.channelId) : null);
  // TikTok is the third publishing platform, so its card sits beside the other two.
  // It has no admin setting yet, which is why it reads the one official URL from
  // the shared module instead of a settings row: the card must not wait for a
  // settings field to exist before it can show the account the site publishes to.
  const tiktokUrl = resolveOfficialSocialUrl(OFFICIAL_TIKTOK_URL, ["tiktok.com"]);
  const hasSocialChannels = Boolean(youtubeChannelUrl || facebookPageUrl || instagramUrl || xUrl || tiktokUrl);

  return (
    <Container className="space-y-10 py-10">
      <header className="space-y-4 text-center">
        <Badge variant="outline" className="mx-auto">{t(locale, "videos.page.zikr-media-hub")}</Badge>
        <h1 className="text-4xl font-bold text-brand-gold text-balance">{t(locale, "videos.page.zikr-videos-social-channels")}</h1>
        <p className="mx-auto max-w-3xl text-lg leading-8 arabic-muted">
          {t(locale, "videos.page.watch-original-zikr-videos-and-the-latest")}
        </p>
      </header>

      {hasSocialChannels ? (
        <section className="space-y-5" aria-label={t(locale, "videos.page.official-social-channels")}>
          <SectionHeader
            title={t(locale, "videos.page.follow-zikr")}
            subtitle={t(locale, "videos.page.official-channels-connected-to-this-video")}
          />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {youtubeChannelUrl ? (
              <Card className="space-y-3 p-5">
                <div className="flex items-center gap-3">
                  {youtubeFeed.channel?.avatarUrl ? (
                    <Image src={youtubeFeed.channel.avatarUrl} alt={youtubeFeed.channel.name} width={56} height={56} className="rounded-full" unoptimized />
                  ) : <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-2xl text-red-400">▶</span>}
                  <div className="min-w-0">
                    <h2 className="font-bold text-brand-cream">{youtubeFeed.channel?.name || (t(locale, "videos.page.official-youtube-channel"))}</h2>
                    <p className="text-xs text-brand-cream/50">
                      {youtubeFeed.channel?.subscriberCount != null
                        ? youtubeFeed.channel.subscriberCount.toLocaleString(isEnglish ? "en" : "ar") + (t(locale, "videos.page.subscribers"))
                        : (t(locale, "videos.page.official-channel"))}
                    </p>
                  </div>
                </div>
                {/* The channel's description is data, in the language the channel wrote it,
                    and only the YouTube card can show one: Facebook's profile carries no
                    description, so on the English page the row read as one card with a
                    paragraph and three without, and the paragraph was Arabic. The Arabic
                    page keeps it; the English page shows the same four cards. */}
                {!isEnglish && youtubeFeed.channel?.description ? (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-brand-cream/45">
                      وصف القناة كما هو منشور
                    </p>
                    <p className="line-clamp-3 text-sm leading-6 text-brand-cream/60">{youtubeFeed.channel.description}</p>
                  </div>
                ) : null}
                <a href={youtubeChannelUrl + (youtubeChannelUrl.includes("?") ? "&" : "?") + "sub_confirmation=1"} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">
                  {t(locale, "videos.page.subscribe-to-youtube")}
                </a>
              </Card>
            ) : null}

            {instagramUrl ? (
              <Card className="flex min-h-40 flex-col justify-between space-y-3 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-fuchsia-500/15 text-2xl font-bold text-fuchsia-300" aria-hidden="true">◎</span>
                  <div className="min-w-0">
                    <h2 className="font-bold text-brand-cream">ZIKR on Instagram</h2>
                    <p className="text-xs text-brand-cream/50">{t(locale, "videos.page.official-photo-and-short-video-channel")}</p>
                  </div>
                </div>
                <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit rounded-lg border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">
                  {t(locale, "videos.page.open-instagram")}
                </a>
              </Card>
            ) : null}
            {xUrl ? (
              <Card className="flex min-h-40 flex-col justify-between space-y-3 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-400/15 text-2xl font-bold text-slate-200" aria-hidden="true">𝕏</span>
                  <div className="min-w-0">
                    <h2 className="font-bold text-brand-cream">ZIKR on X</h2>
                    <p className="text-xs text-brand-cream/50">{t(locale, "videos.page.official-short-updates-and-announcements")}</p>
                  </div>
                </div>
                <a href={xUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit rounded-lg border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">
                  {t(locale, "videos.page.open-x")}
                </a>
              </Card>
            ) : null}
            {facebookPageUrl ? (
              <Card className="space-y-3 p-5">
                <div className="flex items-center gap-3">
                  {facebookProfile?.avatarUrl ? (
                    <Image src={facebookProfile.avatarUrl} alt={facebookProfile.name} width={56} height={56} className="rounded-full" unoptimized />
                  ) : (
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-500/15 text-2xl font-bold text-blue-400">f</span>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-bold text-brand-cream">{facebookProfile?.name || (t(locale, "videos.page.zikr-on-facebook"))}</h2>
                    <p className="text-xs text-brand-cream/50">
                      {facebookProfile?.followersCount != null
                        ? facebookProfile.followersCount.toLocaleString(isEnglish ? "en" : "ar") + (t(locale, "videos.page.followers"))
                        : (t(locale, "videos.page.official-facebook-page"))}
                    </p>
                  </div>
                </div>
                <a href={facebookPageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">
                  {t(locale, "videos.page.follow-like-facebook-page")}
                </a>
              </Card>
            ) : null}
            {tiktokUrl ? (
              <Card className="flex min-h-40 flex-col justify-between space-y-3 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-cyan-400/15 text-2xl font-bold text-cyan-300" aria-hidden="true">♪</span>
                  <div className="min-w-0">
                    <h2 className="font-bold text-brand-cream">{t(locale, "videos.page.zikr-on-tiktok")}</h2>
                    <p className="text-xs text-brand-cream/50">{t(locale, "videos.page.official-short-video-account")}</p>
                  </div>
                </div>
                <a href={tiktokUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit rounded-lg border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">
                  {t(locale, "videos.page.open-tiktok")}
                </a>
              </Card>
            ) : null}
          </div>
          {youtubeFeed.channel?.description ? (
            <Card className="space-y-1 p-5">
              {/* The channel's own description is data and stays as published, in the
                  language the channel wrote it. It sits outside the cards because only one
                  of them can carry one: the YouTube Data API publishes a channel
                  description and the Facebook public profile does not, so inside a card it
                  made the two channels look like a filled card and an empty one. The label
                  is ours, so it follows the page. */}
              <p className="text-xs font-semibold text-brand-cream/45">
                {isEnglish ? "YouTube channel description, as published" : "وصف قناة يوتيوب كما هو منشور"}
              </p>
              <p className="text-sm leading-6 text-brand-cream/60">{youtubeFeed.channel.description}</p>
            </Card>
          ) : null}
          {facebookPageUrl ? (
          <Card className="space-y-4 p-4">
            <h2 className="font-semibold text-brand-cream">{t(locale, "videos.page.latest-facebook-page-posts")}</h2>
            {facebookPosts.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {facebookPosts.map((post) => (
                  <article key={post.id} className="overflow-hidden rounded-xl border border-brand-gold/10 bg-black/20">
                    {post.imageUrl ? (
                      <div className="relative aspect-video bg-black/30">
                        <Image src={post.imageUrl} alt={post.title} fill unoptimized sizes="(max-width: 767px) 100vw, 50vw" className="object-cover" />
                      </div>
                    ) : null}
                    <div className="space-y-3 p-4">
                      <h3 className="font-semibold leading-7 text-brand-gold">{post.title}</h3>
                      {post.body ? <p className="whitespace-pre-line text-sm leading-7 text-brand-cream/65 line-clamp-6">{post.body}</p> : null}
                      {post.videoUrl ? <a href={post.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex text-sm text-brand-gold underline">{t(locale, "videos.page.watch-attached-video")}</a> : null}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-gold/10 pt-3 text-xs text-brand-cream/45">
                        <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                        <a href={post.facebookUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-gold underline">{t(locale, "videos.page.open-on-facebook")}</a>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-brand-gold/10 bg-black/20 p-4 text-sm leading-7 text-brand-cream/55">
                {t(locale, "videos.page.no-confirmed-facebook-publications-are-ava")}
              </p>
            )}
          </Card>
          ) : null}
        </section>
      ) : null}

      {youtubeFeed.videos.length ? (
        <section className="space-y-6">
          <SectionHeader
            title={t(locale, "videos.page.latest-from-our-youtube-channel")}
            subtitle={isEnglish ? youtubeFeed.videos.length + " public channel videos" : youtubeFeed.videos.length + " فيديو من القناة الرسمية"}
          />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {youtubeFeed.videos.map((video) => (
              <YoutubeFeedCard
                key={video.id}
                videoId={video.id}
                title={video.title}
                thumbnailUrl={video.thumbnailUrl}
                publishedLabel={formatDate(video.publishedAt)}
              />
            ))}
          </div>
          {youtubeFeed.stale || youtubeFeed.error ? (
            <p className="text-xs text-brand-cream/45">{t(locale, "videos.page.showing-the-latest-cached-channel-data-whi")}</p>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-6">
        <SectionHeader
          title={t(locale, "videos.page.original-zikr-videos")}
          subtitle={
            videosUnavailable
              ? t(locale, "videos.page.videos-unavailable-now")
              : isEnglish
                ? videos.length + " videos published inside ZIKR"
                : "عدد الفيديوهات المنشورة داخل ذِكر: " + videos.length
          }
        />

        {videos.length ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => {
              // A card for a deleted video is a tap that lands on a 404. It says so instead of
              // offering a black thumbnail and a watch button, and it is not a link.
              const removed = isYoutubeVideoUnavailable(video.youtubeId);
              // YouTube's own poster when the film is published there: the card then costs the
              // metered Cloudinary account nothing, and YouTube already holds the image. A row
              // with no id keeps its stored frame, hook frame included.
              const poster =
                youtubeThumbnailFor(video.youtubeId) ??
                hookFramePoster(video.thumbnailUrl) ??
                video.thumbnailUrl ??
                null;
              const card = (
                <Card className="h-full overflow-hidden transition hover:border-brand-gold/40">
                  <div className="relative aspect-video bg-black/40">
                    {removed ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                        <span className="on-dark text-sm font-semibold text-brand-gold">{t(locale, "videos.page.no-longer-available-on-youtube")}</span>
                        <span className="on-dark text-xs leading-5 text-brand-cream/60">{t(locale, "videos.page.this-video-was-removed-from-youtube")}</span>
                      </div>
                    ) : poster ? (
                      <Image
                        src={poster}
                        alt={video.title}
                        fill
                        unoptimized
                        sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-4xl text-brand-gold/40">▶</div>
                    )}
                    {removed ? null : (
                      <span className="on-dark media-badge-scrim absolute bottom-3 left-3 rounded-full px-3 py-1 text-xs text-brand-gold" style={{ backgroundColor: "#000" }}>{t(locale, "videos.page.on-zikr")}</span>
                    )}
                  </div>
                  <div className="space-y-2 p-4">
                    <h2 className="line-clamp-2 font-semibold text-brand-cream">{video.title}</h2>
                    {video.description ? <p className="line-clamp-2 text-sm leading-6 text-brand-cream/55">{video.description}</p> : null}
                    <div className="flex items-center justify-between gap-3 text-xs text-brand-cream/40">
                      <span>{formatDate(video.createdAt)}</span>
                      {video.duration ? <span>{Math.floor(video.duration / 60)}:{String(video.duration % 60).padStart(2, "0")}</span> : null}
                    </div>
                    {removed ? null : <Button variant="ghost" size="sm" className="px-0 text-brand-gold">{t(locale, "videos.page.watch-video")}</Button>}
                  </div>
                </Card>
              );
              return removed ? (
                <div key={video.id} className="block h-full">{card}</div>
              ) : (
                <Link href={"/videos/" + video.slug} key={video.id} className="block h-full">{card}</Link>
              );
            })}
          </div>
        ) : videosUnavailable ? (
          // data-zikr-unavailable: this render reports a failure, so the Worker must not store it.
          // A stored failure turned a transient 402 into a whole-day outage on 22 December.
          <Card data-zikr-unavailable className="space-y-4 p-8 text-center">
            <h2 className="text-2xl font-bold text-brand-gold">{t(locale, "videos.page.videos-unavailable-now")}</h2>
            <p className="mx-auto max-w-2xl leading-8 text-brand-cream/65">
              {t(locale, "videos.page.videos-unavailable-detail")}
            </p>
          </Card>
        ) : (
          <Card className="space-y-4 p-8 text-center">
            <h2 className="text-2xl font-bold text-brand-gold">{t(locale, "videos.page.no-original-videos-have-been-published-yet")}</h2>
            <p className="mx-auto max-w-2xl leading-8 text-brand-cream/65">
              {t(locale, "videos.page.the-video-factory-runs-on-its-configured-s")}
            </p>
          </Card>
        )}
      </section>
    </Container>
  );
}
