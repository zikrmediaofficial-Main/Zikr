"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useState } from "react";
import { Container } from "@/components/ui/container";

type FeaturedVideo = {
  id: string;
  slug: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  duration?: number;
};

function formatVideoDuration(seconds: number | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function safeThumbnailBackground(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString().replace(/"/g, '%22') : null;
  } catch {
    return null;
  }
}

/**
 * Below-the-fold "recent videos" strip. It loads from /api/home-videos in the browser
 * so the home page itself stays cacheable while the video list keeps going through the
 * same live publication and Kids QA checks on every request.
 */
export function FeaturedVideos({ isEnglish, dir }: { isEnglish: boolean; dir: "rtl" | "ltr" }) {
  const [videos, setVideos] = useState<FeaturedVideo[]>([]);
  useEffect(() => {
    let active = true;
    fetch("/api/home-videos", { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : { videos: [] }))
      .then((payload: { videos?: FeaturedVideo[] }) => {
        if (active && Array.isArray(payload.videos)) setVideos(payload.videos);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
      <section
        className="on-dark border-b border-brand-gold/10 bg-[#061d18]/80 px-3 py-9 sm:px-4 sm:py-12"
        aria-labelledby="featured-videos-heading"
        hidden={videos.length === 0}
        style={{ contentVisibility: 'auto', containIntrinsicSize: '0 560px' }}
      >
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-4" dir={dir}>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/50">{isEnglish ? 'Watch and listen' : 'شاهد واستمع'}</p>
              <h2 id="featured-videos-heading" className="mt-2 text-2xl font-bold text-brand-gold">{isEnglish ? 'Recently published videos' : 'أحدث الفيديوهات المنشورة'}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-brand-cream/55">{isEnglish ? 'Explore recent visual content from the ZIKR library, with a clear path to the original page.' : 'تعرّف على أحدث المحتوى المرئي في مكتبة ذِكر، وافتح صفحة كل فيديو لمراجعة تفاصيله ومصدره.'}</p>
            </div>
            <Link href="/videos" className="rounded-xl border border-brand-gold/25 px-4 py-2.5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/10">{isEnglish ? 'All videos' : 'كل الفيديوهات'}</Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {videos.map((video) => {
              const thumbnail = safeThumbnailBackground(video.thumbnailUrl);
              const duration = formatVideoDuration(video.duration);
              return (
                <Link key={video.id} href={'/videos/' + video.slug} className="group overflow-hidden rounded-2xl border border-brand-gold/15 bg-black/25 shadow-[0_16px_42px_rgba(0,0,0,.2)] transition duration-200 hover:-translate-y-1 hover:border-brand-gold/45 hover:shadow-[0_22px_54px_rgba(0,0,0,.28)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold" dir={dir}>
                  <div className="relative aspect-[9/12] overflow-hidden bg-[radial-gradient(circle_at_50%_20%,rgba(199,168,107,.22),transparent_35%),linear-gradient(145deg,#10372d,#07140f)]" style={thumbnail ? { backgroundImage: `linear-gradient(180deg,rgba(3,15,11,.02)_15%,rgba(3,15,11,.92)_100%),url("${thumbnail}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/5 transition group-hover:from-black/65" />
                    <span className="absolute right-3 top-3 rounded-full border border-brand-gold/25 bg-black/45 px-2.5 py-1 text-[10px] font-semibold text-brand-gold/90">{isEnglish ? 'Published' : 'منشور'}</span>
                    {duration ? <span className="absolute left-3 top-3 rounded-md bg-black/65 px-2 py-1 text-[11px] font-semibold text-white tabular-nums">{duration}</span> : null}
                    <div className="absolute inset-x-0 bottom-0 p-4">
                      <h3 className="line-clamp-2 text-base font-bold leading-7 text-white group-hover:text-brand-gold">{video.title}</h3>
                      {video.description ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/65">{video.description}</p> : null}
                      <p className="mt-3 text-[11px] font-semibold text-brand-gold/85">{isEnglish ? 'Watch video' : 'مشاهدة الفيديو'} ←</p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </Container>
      </section>
  );
}
