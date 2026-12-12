import { PageSkeleton } from '@/components/ui/page-skeleton';

export default function Loading() {
  // This fallback also wraps /about/founder, so it must not supply a page heading.
  return <PageSkeleton cards={6} variant="detail" />;
}
