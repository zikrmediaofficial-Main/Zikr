import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';
import { ZakatPageBody } from '@/features/zakat/components/zakat-page-body';

export const metadata: Metadata = pageMetadata({
  title: 'الزكاة والتذكير السنوي',
  description:
    'احسب زكاة مالك واضبط تذكيراً سنوياً متجدداً بموعد إخراج الزكاة عند حولان الحول — يعمل بدون إنترنت.',
  path: '/zakat',
});

export default function ZakatPage() {
  return <ZakatPageBody />;
}
