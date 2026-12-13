/**
 * مقياس الخط الواحد للوحة الإدارة.
 *
 * قبل هذا الملف كان كل عنوان يُكتب بيده: `mt-2 text-3xl font-bold` مرة،
 * و`text-[13px]` مرة، و`font-semibold` مرة ثالثة، فتختلف أحجام العنوان الواحد
 * بين شاشتين متجاورتين. هذه القيم هي المقياس الوحيد؛ أي شاشة جديدة تستخدمها
 * بدل أن تخترع مقاسًا.
 */
export const ADMIN_TYPE = {
  /** عنوان الصفحة: مرة واحدة في أعلى كل شاشة. */
  pageTitle: "text-3xl font-bold leading-tight text-brand-gold",
  /** عنوان قسم داخل الصفحة. */
  sectionTitle: "text-lg font-semibold text-brand-gold",
  /** نص توضيحي تحت العنوان. */
  body: "text-sm leading-7 text-brand-cream/65",
  /** سطر معلومات صغير: توقيت، مصدر، عدّاد. */
  meta: "text-xs leading-6 text-brand-cream/55",
  /** سطر فوق العنوان يقول أين نحن. */
  eyebrow: "text-xs tracking-[0.2em] text-brand-cream/55",
  /** رقم كبير داخل بطاقة إحصاء. */
  metric: "text-3xl font-bold text-brand-gold",
  /** رقم ثانوي أصغر من metric. */
  metricSmall: "text-2xl font-bold text-brand-gold",
} as const;

export type AdminTypeToken = keyof typeof ADMIN_TYPE;
