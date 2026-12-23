import { createElement } from "react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { ChevronLeft } from "lucide-react";
import { Container } from "@/components/ui/container";
import { resolveIcon } from "@/components/ui/icon-registry";
import { SITE_CATALOG, catalogItemsForLocale, getCatalogItemKey } from "@/lib/navigation/catalog";
import { getSectionDisplayOrder, getSectionVisibility } from "@/features/site-content/services/site-content";
import Image from "next/image";

/**
 * Which sections get a pose in the identity band, and which pose.
 *
 * Keyed by groupId on purpose: a group with no entry renders no figure, so the
 * remaining section pages stay exactly as they are. These are the grid poses, not
 * the full-body exports: the two families carry different head scales, and at 200px
 * the grid pose is the one drawn for that size.
 */
const SECTION_POSES: Record<string, string> = {
  read: "reading",
  remember: "remembering",
  worship: "worship",
  // Both poses already existed and nothing pointed at them: listening was drawn for
  // the audio library, kids for the kids page, and the section landings showed neither.
  listen: "listening",
  kids: "kids",
};

/**
 * One section, on the same system as every other section.
 *
 * The plan's rule for the pages phase: «كل قسم له صفحة أرضية واحدة شكلها واحد:
 * عنوان، وصف سطرين، وكروت موحدة». This component is that shape, so the seven
 * section pages cannot drift apart: a breadcrumb, a deep green identity band with
 * the section's icon and two lines about it, then the section's paths as one kind
 * of card on the cream paper of the نور direction.
 */
export async function SectionLanding({
  groupId,
  isEnglish,
}: {
  groupId: string;
  isEnglish: boolean;
}) {
  const [visibility, order] = await Promise.all([getSectionVisibility(), getSectionDisplayOrder()]);
  const orderIndex = new Map(order.map((key, index) => [key, index]));

  const group = SITE_CATALOG.find((candidate) => candidate.id === groupId);
  if (!group) return null;

  const items = catalogItemsForLocale(group, isEnglish ? "en" : "ar")
    .filter((item) => visibility[getCatalogItemKey(item.href)] !== false)
    .sort(
      (a, b) =>
        (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) -
        (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER),
    );

  const name = isEnglish ? group.en : group.ar;
  const description = isEnglish ? group.descriptionEn : group.descriptionAr;
  const homeHref = isEnglish ? "/en" : "/";
  const sectionsHref = isEnglish ? "/en/sections" : "/sections";

  return (
    <div className="min-h-screen bg-[#fbf7ef] text-brand-emeraldDeep">
      <nav aria-label={isEnglish ? "Breadcrumb" : "مسار التنقل"} className="border-b border-brand-gold/15">
        <Container>
          <ol className="flex flex-wrap items-center gap-2 py-3 text-xs text-brand-emeraldDeep/55">
            <li>
              <Link href={homeHref} className="hover:text-[#8a6828]">
                {isEnglish ? "Home" : "الرئيسية"}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link href={sectionsHref} className="hover:text-[#8a6828]">
                {isEnglish ? "Sections" : "الأقسام"}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="font-semibold text-brand-emeraldDeep">
              {name}
            </li>
          </ol>
        </Container>
      </nav>

      <header className="overflow-hidden border-b border-brand-gold/20 bg-[#0E4B45] text-[#f7f1e3]">
        <Container>
          <div className="flex items-end justify-between gap-4 py-8 sm:py-10">
            <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand-gold/40 bg-black/15 text-brand-gold">
                {createElement(resolveIcon(group.icon), { className: "h-5 w-5", "aria-hidden": true })}
              </span>
              <h1
                className="text-3xl font-bold leading-tight text-brand-gold sm:text-4xl"
                style={{ fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
              >
                {name}
              </h1>
              {/* The mark sits at the end of the identity row, centred on the title, in
                  mono-light: zikr-dhal-mark.svg is currentColor and would inherit the
                  band's brand-gold, which reads as a badge rather than as furniture. */}
              <Image
                src="/branding/zikr-dhal-mono-light.svg"
                alt=""
                aria-hidden="true"
                width={20}
                height={20}
                unoptimized
                className="shrink-0 opacity-90"
              />
            </div>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[#f7f1e3]/75">{description}</p>
            <p className="mt-2 text-[11px] font-semibold tracking-[0.16em] text-brand-gold/70">
              {items.length} {isEnglish ? "paths" : "مسارات"}
            </p>
            </div>
            {SECTION_POSES[groupId] ? (
              <div className="relative flex shrink-0 items-end pb-1 sm:pe-6">
                {/* The emerald thobe measures a 0.03 luminance gap against this band, so
                    he would vanish on it. The plate is cream paper, its radius half his
                    rendered width plus 6px, centred on him, and its bottom is clipped by
                    the band's lower edge so it reads as ground he stands on. On a phone the plate is
                    a flat ellipse, not a circle: at a 140px figure a full circle reads as a
                    pale shape behind him rather than the ground under his feet. */}
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-1/2 h-[74px] w-[110px] -translate-x-[47%] translate-y-[42%] rounded-[50%] bg-[#FBF7EF] sm:h-[212px] sm:w-[212px] sm:rounded-full"
                />
                <Image
                  src={`/video/shows/layl/layl-${SECTION_POSES[groupId]}-bust-1024.png`}
                  alt={isEnglish ? `Layl in the ${name} section` : `ليل في قسم ${name}`}
                  width={1024}
                  height={1024}
                  sizes="200px"
                  className="relative h-auto w-[140px] sm:w-[200px]"
                />
              </div>
            ) : null}
          </div>
        </Container>
      </header>

      <main className="py-8 sm:py-10">
        <Container>
          {/* One mark per landing, at the head of the paths list, not one per card: a
              mark on every card is a logo repeated, and the ask was an identity. */}
          <Image
            src="/branding/zikr-dhal-mono-dark.svg"
            alt=""
            aria-hidden="true"
            width={20}
            height={20}
            unoptimized
            className="mb-3"
          />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="group flex flex-col rounded-2xl border border-brand-gold/25 bg-white/70 p-4 shadow-[0_10px_28px_rgba(14,75,69,0.07)] transition hover:-translate-y-0.5 hover:border-brand-gold/55 hover:bg-white/90"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-brand-gold/30 bg-brand-gold/10 text-[#8a6828]">
                        {createElement(resolveIcon(item.icon), { className: "h-5 w-5", "aria-hidden": true })}
                      </span>
                      <ChevronLeft
                        className="mt-1 h-4 w-4 text-brand-emeraldDeep/30 transition-transform group-hover:-translate-x-1 group-hover:text-[#8a6828]"
                        aria-hidden="true"
                      />
                    </div>
                    <h2 className="mt-3 font-bold text-brand-emeraldDeep group-hover:text-[#8a6828]">
                      {isEnglish ? item.en : item.ar}
                    </h2>
                    <p className="mt-1 text-[12px] leading-6 text-brand-emeraldDeep/65">
                      {isEnglish ? item.descriptionEn : item.descriptionAr}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={sectionsHref}
              className="inline-flex min-h-11 items-center rounded-xl border border-brand-gold/35 px-5 text-sm font-semibold text-[#8a6828] transition hover:bg-brand-gold/10"
            >
              {isEnglish ? "All sections" : "كل الأقسام"}
            </Link>
            <Link
              href={homeHref}
              className="inline-flex min-h-11 items-center rounded-xl bg-[#0E4B45] px-5 text-sm font-semibold text-[#f7f1e3] transition hover:bg-[#0b3b36]"
            >
              {isEnglish ? "Back to the home page" : "رجوع للرئيسية"}
            </Link>
          </div>
        </Container>
      </main>
    </div>
  );
}
