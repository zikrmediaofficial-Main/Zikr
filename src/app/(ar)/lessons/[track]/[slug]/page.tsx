import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { Button } from "@/components/ui/button";
import { pageMetadata } from "@/lib/site";
import { getLesson } from "@/lib/content/lessons";
import { LessonAudio } from "@/features/lessons/components/lesson-audio";
import { LessonQuiz } from "@/features/lessons/components/lesson-quiz";
import { LessonRecorder } from "@/features/lessons/components/lesson-recorder";
import { LessonDoneBadge } from "@/features/lessons/components/lesson-done-badge";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


export const revalidate = 3600;

async function generateStaticParamsUnsafe() {
  const { readLessonTracks, visibleLessons } = await import("@/lib/content/lessons");
  const tracks = await readLessonTracks();
  return tracks.flatMap((track) =>
    visibleLessons(track).map((lesson) => ({ track: track.track, slug: lesson.slug })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ track: string; slug: string }>;
}): Promise<Metadata> {
  const { track, slug } = await params;
  const found = await getLesson(track, slug);
  if (!found) return pageMetadata({ title: "درس", description: "دروس ذِكرٌ.", path: `/lessons/${track}/${slug}` });
  return pageMetadata({
    title: found.lesson.title,
    description: found.lesson.summary ?? found.track.subtitle,
    path: `/lessons/${found.track.track}/${found.lesson.slug}`,
  });
}

export default async function LessonPage({
  params,
}: {
  params: Promise<{ track: string; slug: string }>;
}) {
  const { track, slug } = await params;
  const found = await getLesson(track, slug);
  if (!found) notFound();
  const { track: parent, lesson, previous, next } = found;

  const facts = [
    `الدرس ${lesson.order} من ${parent.lessons.length}`,
    ...(lesson.minutes ? [`${lesson.minutes} دقايق قراية`] : []),
  ];

  return (
    <DetailShell
      groupId="read"
      sectionHref={`/lessons/${parent.track}`}
      sectionLabel={parent.title}
      title={lesson.title}
      subtitle={lesson.summary ?? null}
      facts={facts}
    >
      <article className="space-y-4">
        {(lesson.rules ?? []).map((rule, index) => (
          <DetailCard key={rule.title} className="space-y-2">
            <h2 className="text-lg font-bold text-[#8a6828]">
              {index + 1}. {rule.title}
            </h2>
            <p className="leading-8 text-brand-emeraldDeep/85">{rule.body}</p>
          </DetailCard>
        ))}
      </article>

      {lesson.evidence && lesson.evidence.length > 0 ? (
        <DetailCard className="space-y-2">
          <h2 className="text-lg font-bold text-[#8a6828]">المصادر</h2>
          <ul className="space-y-1 text-sm leading-7 text-brand-emeraldDeep/85">
            {lesson.evidence.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
          <p className="text-xs leading-6 text-brand-emeraldDeep/55">
            المصادر مأخوذة من متن الدرس، ودرجة كل حديث مذكورة في موضعه.
          </p>
        </DetailCard>
      ) : null}

      {lesson.drill ? (
        <DetailCard className="space-y-2 border-brand-gold/40 bg-brand-gold/10">
          <h2 className="text-lg font-bold text-[#8a6828]">تمرين</h2>
          <p className="leading-8 text-brand-emeraldDeep/85">{lesson.drill}</p>
        </DetailCard>
      ) : null}

      {lesson.audio ? <LessonAudio example={lesson.audio} /> : null}

      {lesson.drill ? <LessonRecorder example={lesson.audio ?? undefined} /> : null}

      <LessonDoneBadge track={parent.track} slug={lesson.slug} />

      {lesson.questions && lesson.questions.length > 0 ? (
        <LessonQuiz questions={lesson.questions} track={parent.track} slug={lesson.slug} />
      ) : null}

      <nav className="flex items-center justify-between gap-3 pt-2">
        {previous ? (
          <Button href={`/lessons/${parent.track}/${previous.slug}`} variant="secondary">
            → {previous.title}
          </Button>
        ) : (
          <span />
        )}
        {next ? (
          <Button href={`/lessons/${parent.track}/${next.slug}`}>
            {next.title} ←
          </Button>
        ) : (
          <Button href={`/lessons/${parent.track}`} variant="secondary">
            رجع لفهرس الدروس
          </Button>
        )}
      </nav>

      {parent.source ? (
        <p className="text-xs leading-6 text-brand-emeraldDeep/55">
          المصدر: {parent.source.name}
          {parent.source.note ? ` — ${parent.source.note}` : ""}
        </p>
      ) : null}
    </DetailShell>
  );
}

/**
 * Pages whose published read failed are not prerendered.
 *
 * The build renders ~1,750 pages and each one reads published content. When that read fails, the
 * service falls back to repo data, and prerendering the page freezes that fallback into the static
 * output where no page check can tell it apart from the published record. On 2026-12-13 that
 * happened 384 times in one build. Returning no params instead makes the first request render the
 * page at the Worker, which reaches the database.
 */
export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await generateStaticParamsUnsafe();
  return skipPrerenderWhenReadFailed("/lessons/[track]/[slug]", mark, params);
}
