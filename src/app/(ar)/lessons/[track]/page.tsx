import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetailShell } from "@/features/sections/components/detail-shell";
import { pageMetadata } from "@/lib/site";
import { getTrack, visibleLessons } from "@/lib/content/lessons";
import { LessonTrackList } from "@/features/lessons/components/lesson-track-list";

export const revalidate = 3600;

export function generateStaticParams() {
  return [{ track: "tajweed" }, { track: "fiqh" }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ track: string }>;
}): Promise<Metadata> {
  const { track } = await params;
  const found = await getTrack(track);
  if (!found) return pageMetadata({ title: "الدروس", description: "دروس ذِكرٌ.", path: `/lessons/${track}` });
  return pageMetadata({
    title: found.title,
    description: found.subtitle,
    path: `/lessons/${found.track}`,
  });
}

export default async function TrackPage({ params }: { params: Promise<{ track: string }> }) {
  const { track } = await params;
  const found = await getTrack(track);
  if (!found) notFound();
  const lessons = visibleLessons(found);

  return (
    <DetailShell
      groupId="read"
      sectionHref="/lessons"
      sectionLabel="الدروس"
      title={found.title}
      subtitle={found.subtitle}
    >
      <LessonTrackList
        track={found.track}
        lessons={lessons.map((lesson) => ({
          slug: lesson.slug,
          title: lesson.title,
          summary: lesson.summary ?? null,
          minutes: lesson.minutes ?? null,
        }))}
      />

      {found.source ? (
        <p className="mx-auto max-w-2xl text-center text-xs leading-6 text-brand-emeraldDeep/55">
          المصدر: {found.source.name}
          {found.source.note ? ` — ${found.source.note}` : ""}
        </p>
      ) : null}
    </DetailShell>
  );
}
