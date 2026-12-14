"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import Image from "next/image";
import { useEffect, useState } from "react";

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

function safeThumbnailUrl(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The video shelf inside the homepage's "new on ZIKR" band.
 *
 * It is a shelf, not a section: the page owns the band, its heading and its
 * background, so the articles and the videos read as one block of new material
 * instead of two stacked strips.
 *
 * Each card carries a real image element rather than a CSS background, so the browser
 * discovers and prioritises it, and a card whose thumbnail fails keeps a
 * branded frame instead of collapsing into an empty dark rectangle.
 *
 * It loads from /api/home-videos in the browser so the home page itself stays
 * cacheable while the video list keeps going through the same live publication
 * and Kids QA checks on every request.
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

  if (videos.length === 0) return null;

  return (
    <div className="mt-10" dir={dir}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 id="featured-videos-heading" className="text-lg font-bold text-[#e6d7b3]">
          {isEnglish ? 'Latest videos' : 'أحدث الفيديوهات'}
        </h3>
        <Link href="/videos" className="text-sm text-[#cbb98a] transition hover:text-[#e6d7b3]">
          {isEnglish ? 'All videos' : 'كل الفيديوهات'}
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {videos.map((video) => {
          const thumbnail = safeThumbnailUrl(video.thumbnailUrl);
          const duration = formatVideoDuration(video.duration);
          return (
            <Link
              key={video.id}
              href={'/videos/' + video.slug}
              className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[.05] transition duration-200 hover:-translate-y-0.5 hover:border-brand-gold/40 hover:bg-white/[.08] motion-reduce:transform-none motion-reduce:transition-none"
            >
              <div className="relative aspect-video overflow-hidden bg-[radial-gradient(circle_at_50%_20%,rgba(199,168,107,.22),transparent_35%),linear-gradient(145deg,#10372d,#07140f)]">
                {thumbnail ? (
                  // The poster comes from the video record, and its host is not always
                  // one the optimiser may fetch, so it is rendered unoptimised: still a
                  // real Image element, which the AdSense source check requires.
                  <Image
                    src={thumbnail}
                    alt=""
                    width={480}
                    height={270}
                    unoptimized
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] motion-reduce:transform-none motion-reduce:transition-none"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                {duration ? (
                  <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                    {duration}
                  </span>
                ) : null}
              </div>
              <div className="p-3">
                <p className="line-clamp-2 text-sm font-bold leading-6 text-[#e6d7b3] group-hover:text-[#f0e6cd]">
                  {video.title}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
