import { ContentGuide } from "@/components/content/content-guide";
import { pageMetadata } from '@/lib/site';
import { getRequestLocale } from "@/lib/i18n/server";
import type { Metadata } from 'next';
import OfflineLibraryClient from './offline-library-client';

export const metadata: Metadata = pageMetadata({
  title: 'مكتبة ذِكر الأوفلاين',
  description:
    'مكتبة ذِكر الأوفلاين للمحتويات العامة المتاحة بدون اتصال بالإنترنت مع دعم PWA وCache Storage وIndexedDB.',
  path: '/offline-library',
});

/**
 * The guide under the library is the site's own editorial copy, so it follows the URL tree
 * like every other server page. It used to be Arabic-only, which put eleven Arabic lines
 * under the English heading on /en/offline-library.
 */
const GUIDES = {
  ar: {
    title: "ما الذي يعنيه العمل بدون اتصال؟",
    intro:
      "مكتبة الأوفلاين تعرض فقط الأصول التي صممت المنصة لتخزينها محليًا، مع الاعتماد على PWA وCache Storage وIndexedDB حسب نوع المحتوى.",
    items: [
      "الأوفلاين لا يعني أن كل بيانات الحساب أو كل الوسائط الخارجية ستعمل بلا إنترنت.",
      "المحتويات الشخصية والبيانات التي تحتاج جلسة مستخدم أو خدمة خارجية قد تتطلب اتصالًا عند فتحها.",
      "يمكن استخدام صفحة الأوفلاين للتأكد مما تم تخزينه محليًا بدل افتراض أن كل الصفحات قابلة للعمل دون اتصال.",
      "عند إضافة محتوى جديد، يجب أن يمر عبر فحص الأصول والأوفلاين قبل اعتباره متاحًا دون شبكة.",
    ],
    links: [
      { label: "القرآن", href: "/quran" },
      { label: "المكتبة", href: "/library" },
      { label: "دليل المنصة", href: "/platform" },
    ],
    note: "لا نعرض روابط خارجية على أنها موارد أوفلاين. إذا كان المورد يعتمد على CDN أو API خارجيًا، تبقى حالته واضحة للمستخدم.",
  },
  en: {
    title: "What working offline actually covers",
    intro:
      "The offline library lists only the assets the platform is built to keep on your device, using the PWA cache, Cache Storage and IndexedDB depending on the kind of content.",
    items: [
      "Offline does not mean every piece of account data or every external media file will work without a connection.",
      "Personal content, and anything that needs a signed-in session or an outside service, may still need a connection when you open it.",
      "Use the offline page to see what is actually stored on this device instead of assuming every page works without a network.",
      "New content passes the asset and offline check before it is treated as available offline.",
    ],
    links: [
      { label: "Quran", href: "/quran" },
      { label: "Library", href: "/library" },
      { label: "Platform guide", href: "/platform" },
    ],
    note: "We do not label outside links as offline resources. If a resource depends on an external CDN or API, its state stays clear to you.",
  },
} as const;

export default async function OfflineLibraryPage() {
  const locale = await getRequestLocale();
  const guide = GUIDES[locale === "en" ? "en" : "ar"];

  return (
    <>
      <OfflineLibraryClient />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          locale={locale === "en" ? "en" : "ar"}
          title={guide.title}
          intro={guide.intro}
          items={[...guide.items]}
          links={[...guide.links]}
          note={guide.note}
        />
      </div>
    </>
  );
}
