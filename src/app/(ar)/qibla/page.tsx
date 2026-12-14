'use client';

import { ContentGuide } from "@/components/content/content-guide";
import { useLanguage } from "@/components/layout/language-provider";

import { QiblaPage } from '@/features/qibla/components/qibla-page';

/**
 * The guide under the qibla tool is our own copy, so it follows the page language. The tool
 * above it keeps its own labels.
 */
const guide = {
  ar: {
    title: "فهم اتجاه القبلة",
    intro:
      "يُعرض اتجاه القبلة كزاوية حسابية من موقع المستخدم نحو المسجد الحرام، ثم تُقارن هذه الزاوية باتجاه الهاتف عند توفر حساس البوصلة.",
    items: [
      "يمكن استخدام الموقع التلقائي، أو اختيار مدينة جاهزة، أو إدخال خط العرض والطول يدويًا.",
      "القيمة بالدرجات هي Bearing محسوب من الشمال؛ السهم يتغير عند دوران الهاتف عندما تتوفر بيانات الاتجاه.",
      "دقة البوصلة تعتمد على الجهاز والبيئة المحيطة؛ المعادن والمغناطيسات وبعض الأغطية قد تؤثر على الاستشعار.",
      "إذا تعذر حساس الاتجاه، يبقى الحساب العددي للزاوية والمسافة إلى مكة ظاهرًا ويمكن استخدامه كمرجع.",
    ],
    links: [
      { label: "مواقيت الصلاة", href: "/prayer-times" },
      { label: "الإعدادات", href: "/settings" },
    ],
    note: "الصفحة لا تحتاج إلى اسم أو عنوان دقيق للمستخدم؛ يكفي موقع جغرافي صالح لحساب الاتجاه.",
  },
  en: {
    title: "Understanding the qibla direction",
    intro:
      "The qibla is shown as a calculated angle from your position towards the Sacred Mosque, then compared with the phone's heading where a compass sensor is available.",
    items: [
      "You can use automatic location, pick a ready city, or enter latitude and longitude by hand.",
      "The value in degrees is a bearing measured from north; the arrow moves as the phone turns, where heading data is available.",
      "Compass accuracy depends on the device and what is around it; metal, magnets and some cases can affect the sensor.",
      "If there is no heading sensor, the calculated angle and the distance to Mecca stay on screen and can be used as a reference.",
    ],
    links: [
      { label: "Prayer times", href: "/prayer-times" },
      { label: "Settings", href: "/settings" },
    ],
    note: "The page does not need your name or an exact address; a valid location is enough to work out the direction.",
  },
} as const;

export default function Page() {
  const { isEnglish } = useLanguage();
  const text = guide[isEnglish ? "en" : "ar"];

  return (
    <>
      <QiblaPage />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          title={text.title}
          intro={text.intro}
          items={[...text.items]}
          links={[...text.links]}
          note={text.note}
        />
      </div>
    </>
  );
}
