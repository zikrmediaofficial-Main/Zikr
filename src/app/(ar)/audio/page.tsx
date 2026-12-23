import { ListeningLinks } from "@/components/layout/listening-links";
import type { Metadata } from 'next';
import { Container } from '@/components/ui/container';
import { AudioLibrary } from '@/components/audio/audio-library';
import { TakbeeratPlayer } from '@/components/audio/takbeerat-player';
import { Headphones, ShieldCheck } from 'lucide-react';
import Image from 'next/image';
import { pageMetadata } from '@/lib/site';

export const metadata: Metadata = pageMetadata({
  title: 'مكتبة الصوتيات',
  description: 'مكتبة موحدة للأذان والذكر والصلاة على النبي والتذكيرات الصوتية في منصة ذِكر.',
  path: '/audio',
});

export default function AudioPage() {
  return (
    <Container className="py-10 sm:py-14" dir="rtl">
      <header className="mx-auto flex max-w-5xl flex-col items-center gap-6 sm:flex-row-reverse sm:items-center sm:justify-center sm:gap-10">
        <div className="min-w-0 max-w-2xl text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold"><Headphones className="h-7 w-7" /></span>
        <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-brand-gold/65">AUDIO LIBRARY</p>
        <h1 className="mt-2 text-4xl font-bold text-brand-gold">مكتبة الصوتيات</h1>
        <p className="mt-4 text-base leading-8 text-brand-cream/70">مكان واحد لتشغيل الأذان والذكر والصلاة على النبي والتذكيرات، مع مصدر واضح لكل مقطع ودعم للمقاطع التي يديرها فريق ذِكر.</p>
        </div>
        {/* Same grammar as a section landing: the pose stands on a cream disc whose
            bottom is clipped by the panel edge, so the artwork's canvas edge reads as
            ground instead of a hard cut. Width only, never cropped.
            The state is listening, not remembering: this is the page where a reader
            chooses something to hear, and the listening pose was drawn for it. */}
        <div className="relative shrink-0 overflow-hidden rounded-[1.75rem] bg-[#0E4B45] px-4 pt-5 sm:px-6 sm:pt-7">
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-1/2 h-[118px] w-[118px] -translate-x-[47%] translate-y-[42%] rounded-full bg-[#FBF7EF] sm:h-[176px] sm:w-[176px]"
          />
          <Image
            src="/video/shows/layl/layl-listening-bust-1024.png"
            alt="ليل يستمع إلى الذكر"
            width={1024}
            height={1024}
            sizes="220px"
            className="relative block h-auto w-[150px] sm:w-[220px]"
            priority={false}
          />
        </div>
      </header>
      <section className="mx-auto mt-8 max-w-5xl rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-gold" />
          <p className="text-sm leading-7 text-brand-cream/70">الصوت الافتراضي يعمل محليًا حتى عند غياب اتصال قاعدة البيانات، وعند تعيين مقطع أساسي من الإدارة تنتقل الواجهة إليه تلقائيًا من خلال API الموحد.</p>
        </div>
      </section>
      <ListeningLinks current="/audio" />
      <TakbeeratPlayer />
      <div className="mt-8"><AudioLibrary /></div>
    </Container>
  );
}
