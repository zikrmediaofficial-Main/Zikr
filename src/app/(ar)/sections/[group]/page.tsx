import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_CATALOG } from "@/lib/navigation/catalog";
import { SectionLanding } from "@/features/sections/components/section-landing";
import { getRequestLocale } from "@/lib/i18n/server";

// One page per section, prerendered like the rest of the public pages: the
// section list only changes when the catalogue changes.
export const dynamic = "force-static";
export const revalidate = false;

export function generateStaticParams() {
  return SITE_CATALOG.map((group) => ({ group: group.id }));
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
  if (!SITE_CATALOG.some((candidate) => candidate.id === group)) notFound();
  // The English tree re-exports this page, so the locale comes from the request
  // rather than being fixed here.
  const locale = await getRequestLocale();
  return <SectionLanding groupId={group} isEnglish={locale === "en"} />;
}
