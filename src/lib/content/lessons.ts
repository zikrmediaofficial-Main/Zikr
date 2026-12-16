
/**
 * Lessons live as files, one file per track, so a lesson can be reviewed and
 * published without touching code. A lesson with `published: false` (or
 * `status: "draft"`) is counted but never rendered.
 */
export type LessonRule = { title: string; body: string };

/** A recitation that demonstrates the lesson's rule, played from the ayah audio. */
export type LessonAudioExample = { surah: number; ayah: number; name?: string; note?: string };

/**
 * One multiple-choice check on the lesson's own text. `answer` indexes `options`.
 * `basis` quotes the lesson verbatim and `answerKey` is the phrase inside that
 * quote which states the answer; scripts/verify-lesson-quiz.mjs fails the build
 * if either stops matching the lesson, so an answer can never drift from its rule.
 */
export type LessonQuestion = {
  q: string;
  options: string[];
  answer: number;
  why?: string;
  basis?: string;
  answerKey?: string;
};

export type Lesson = {
  id: string;
  slug: string;
  order: number;
  title: string;
  minutes?: number;
  summary?: string;
  rules?: LessonRule[];
  drill?: string;
  audio?: LessonAudioExample;
  questions?: LessonQuestion[];
  unit?: string;
  question?: string | null;
  body?: string | null;
  evidence?: string[];
  status?: string;
  published?: boolean;
};

export type LessonTrack = {
  track: string;
  title: string;
  /** The track in English. Optional so an unreviewed track falls back to its Arabic. */
  titleEn?: string;
  subtitle: string;
  subtitleEn?: string;
  status?: string;
  source?: { name: string; note?: string };
  units?: { id: string; title: string; order: number; lessons: string[] }[];
  lessons: Lesson[];
};

let cache: LessonTrack[] | null = null;

export function isLessonVisible(lesson: Lesson): boolean {
  if (lesson.published === false) return false;
  if (lesson.status === "draft") return false;
  return Array.isArray(lesson.rules) && lesson.rules.length > 0;
}

export async function readLessonTracks(): Promise<LessonTrack[]> {
  if (cache) return cache;
  const { lessonTracks } = await import("./lessons-data");
  cache = lessonTracks.map((track) => ({
    ...track,
    lessons: [...track.lessons].sort((a, b) => a.order - b.order),
  }));
  return cache;
}

export async function getTrack(track: string): Promise<LessonTrack | null> {
  const tracks = await readLessonTracks();
  return tracks.find((row) => row.track === track) ?? null;
}

export function visibleLessons(track: LessonTrack): Lesson[] {
  return track.lessons.filter(isLessonVisible);
}

export async function getLesson(
  track: string,
  slug: string,
): Promise<{ track: LessonTrack; lesson: Lesson; previous: Lesson | null; next: Lesson | null } | null> {
  const found = await getTrack(track);
  if (!found) return null;
  const list = visibleLessons(found);
  const index = list.findIndex((row) => row.slug === slug);
  if (index === -1) return null;
  return {
    track: found,
    lesson: list[index],
    previous: index > 0 ? list[index - 1] : null,
    next: index < list.length - 1 ? list[index + 1] : null,
  };
}
