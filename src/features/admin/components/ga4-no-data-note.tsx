/**
 * Why the GA4 block reads zero, and why that stops being recoverable.
 *
 * The Google Tag container was deleted on 27 November 2026, so the property has received no
 * data since and the Data API honestly answers zero. The deleted container leaves Google's
 * trash on 27 December 2026; after that the only route is a new container. Both dates belong
 * on the card, not in a chat message: someone seeing zeros needs to know they are real, and
 * someone reading the card after the second date needs to know the old container is gone.
 *
 * Readable on purpose: this is the answer to "why is this zero", so it takes the card's
 * readable ink rather than the muted grey the period note above it uses. It lives in its own
 * file with no server imports so the render harness can measure the same markup the panel
 * ships instead of a copy of it.
 */
const GA4_TAG_CONTAINER_DELETED_ON = "27 نوفمبر 2026";
const GA4_TAG_CONTAINER_TRASH_ENDS_ON = "27 ديسمبر 2026";

export function Ga4NoDataNote() {
  return (
    <p className="text-xs leading-5 text-brand-cream/85">
      لا تصل أي بيانات إلى هذه الخاصية منذ حذف حاوية Google Tag في {GA4_TAG_CONTAINER_DELETED_ON}، فالأصفار هنا حقيقية ولا تعني أن القراءة تعطلت. الحاوية المحذوفة تصبح غير قابلة للاستعادة بعد {GA4_TAG_CONTAINER_TRASH_ENDS_ON}، وحينها لا طريق إلا إنشاء حاوية جديدة.
    </p>
  );
}
