import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { SITE_CATALOG } from "@/lib/navigation/catalog";
import { SectionLanding } from "@/features/sections/components/section-landing";
import { getRequestLocale } from "@/lib/i18n/server";
import { localizePath } from "@/lib/i18n/paths";

// One prerendered page per catalogue group. SectionLanding also reads the
// database-backed visibility and ordering settings. Do not publish these as
// frozen static assets: the admin save revalidates the settings tag, but does
// not trigger a deployment or verify the new snapshot.
export const dynamic = "force-static";
export const revalidate = false;

export function generateStaticParams() {
  // A one-item group has no landing of its own: the catalogue links to its item and next.config
  // redirects the group URL there. Prerendering an empty landing for it would put a page in the
  // build that no reader is ever sent to.
  return SITE_CATALOG.filter((group) => group.items.length > 1).map((group) => ({ group: group.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ group: string }> }): Promise<Metadata> {
  const { group } = await params;
  const found = SITE_CATALOG.find((candidate) => candidate.id === group);
  if (!found) return {};
  return {
    title: `${found.ar} | أقسام ذِكر`,
    description: found.descriptionAr,
    alternates: { canonical: `/sections/${found.id}` },
  };
}

export default async function SectionPage({ params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  const found = SITE_CATALOG.find((candidate) => candidate.id === group);
  if (!found) notFound();
  // The English tree re-exports this page, so the locale comes from the request
  // rather than being fixed here.
  const locale = await getRequestLocale();
  // A one-item group sends the reader to the item itself, the same rule the catalogue link
  // follows. The redirect in next.config answers first in production; this keeps the page
  // honest wherever that rule does not apply, such as a preview.
  if (found.items.length === 1) permanentRedirect(localizePath(found.items[0].href, locale));
  return <SectionLanding groupId={group} isEnglish={locale === "en"} />;
}
