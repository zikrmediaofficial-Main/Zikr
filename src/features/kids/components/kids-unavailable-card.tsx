import type { Locale } from "@/lib/i18n";
import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";

/**
 * What a kids detail page says when the row could not be read at all.
 *
 * This is the third state, not the second. A slug that is absent or hidden answers 404 through
 * `notFound()`; a read that failed - the project restricted for egress, a gateway answering 402,
 * a timeout - is not a statement about the item, so it must not borrow the 404's words. Until
 * 2026-12-22 the layout flattened both into `notFound()`, and a visitor was told the activity had
 * been deleted while every REST call behind it was answering 402.
 *
 * It renders from the bundle: no read, no client component, no second request. That is deliberate.
 * The failure path is the one path that has to be cheap, because the same Worker invocation is the
 * one that ran out of CPU and answered Cloudflare's 1102 instead of a page.
 *
 * The status stays 200 with `noindex` metadata, which is the shape `/videos/[slug]` already uses
 * for the same case: a layout cannot set a status, and throwing to get a 5xx renders the error
 * boundary - more work than the page this card replaces, and on this route a bare "Internal Server
 * Error" when the throw is what exhausts the budget.
 */
export function KidsUnavailableCard({ locale }: { locale: Locale }) {
  return (
    <Container className="py-16">
      <Card data-zikr-unavailable className="space-y-4 p-8 text-center">
        <h1 className="text-xl font-bold text-brand-gold">{t(locale, "kids.detail.unavailable.title")}</h1>
        <p className="text-sm leading-6 text-brand-cream/70">{t(locale, "kids.detail.unavailable.body")}</p>
        <Link href="/kids" className="inline-block text-sm font-semibold text-brand-gold underline">
          {t(locale, "kids.detail.unavailable.back")}
        </Link>
      </Card>
    </Container>
  );
}
