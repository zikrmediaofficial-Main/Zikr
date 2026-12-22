import { NextResponse } from 'next/server';
import { getVideoBySlug } from '@/features/videos/services/videos';
import { ServiceError } from '@/lib/types/common';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!slug || !/^[A-Za-z0-9._-]+$/.test(slug)) {
    return NextResponse.json({ error: 'Invalid video slug' }, { status: 400 });
  }

  // A read that failed is not a missing film. getVideoBySlug throws for it, and an uncaught throw
  // here answered 500 with an empty body - which told a caller nothing. The answer is a 503 with the
  // service's own sentence, so "we could not ask" is distinguishable from "it is not there".
  let video: Awaited<ReturnType<typeof getVideoBySlug>>;
  try {
    video = await getVideoBySlug(slug);
  } catch (error) {
    if (error instanceof ServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code ?? 'VIDEO_UNAVAILABLE' },
        { status: error.statusCode ?? 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    throw error;
  }
  if (!video) {
    return NextResponse.json({ error: 'Video not found' }, { status: 404 });
  }

  return NextResponse.json(video, {
    headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400' },
  });
}
