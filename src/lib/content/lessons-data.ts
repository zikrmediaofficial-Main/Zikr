// Content is imported at build time, not read from disk: the Cloudflare worker
// has no filesystem at request time, so readFile/readdir would return nothing.
import fiqh from "../../../content/lessons/fiqh.json";
import tajweed from "../../../content/lessons/tajweed.json";
import type { LessonTrack } from "./lessons";

export const lessonTracks: LessonTrack[] = [tajweed, fiqh] as unknown as LessonTrack[];
