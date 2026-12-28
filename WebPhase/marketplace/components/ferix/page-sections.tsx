import { getCataloguePage, getHome, listAdverts } from "@/lib/api";
import { savedIds } from "@/lib/data";
import {
  RenderSections,
  isSectionOn,
  type HomePayload,
  type Section,
} from "@/components/ferix/render-sections";

/**
 * The heading and intro a listing page was given in the console.
 *
 * Eight listing pages had their titles typed into the page files, so an owner
 * could rename the homepage but not the page listing every department. Each now
 * has a document of its own; this reads it and falls back to the page's own
 * wording when the field is blank, so a page can never lose its name by being
 * saved empty.
 */
export async function listingText(
  pageType: string,
  fallback: { heading: string; intro?: string },
): Promise<{
  heading: string;
  intro?: string;
  perPage?: number;
  defaultSort?: string;
  showFilters?: boolean;
}> {
  const page = await getCataloguePage(pageType).catch(() => null);
  const settings = (page?.settings ?? {}) as {
    heading?: string; intro?: string; perPage?: number;
    defaultSort?: string; showFilters?: boolean;
  };
  return {
    heading: settings.heading?.trim() || fallback.heading,
    intro: settings.intro?.trim() || fallback.intro,
    perPage: settings.perPage,
    defaultSort: settings.defaultSort,
    showFilters: settings.showFilters,
  };
}

/**
 * Bands above a working page, without taking the page over.
 *
 * PageBody replaces a page with its blocks — right for policies, which are only
 * words. Explore is not that: it is the listing engine, with filters, sorting and
 * a result grid that must keep working. So this renders any bands the owner adds
 * ABOVE the results, and renders nothing at all when there are none.
 *
 * Never wrap a functional page in PageBody; use this.
 */
export async function PageSections({ pageType }: { pageType: string }) {
  const [page, home, saved] = await Promise.all([
    getCataloguePage(pageType).catch(() => null),
    getHome().catch(() => null),
    savedIds().catch(() => [] as string[]),
  ]);

  if (!page?.page || !home) return null;

  const sections = page.sections
    .filter((section) => section && isSectionOn(section.visible, true))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  if (!sections.length) return null;

  const advertSection = sections.find((section) => section.type === "promo_slots");
  const adverts = advertSection
    ? (await listAdverts(advertSection.placement || "home").catch(() => ({ adverts: [] }))).adverts
    : [];
  const renderHome = { ...home, placements: page.placements ?? {} } as unknown as HomePayload;

  return (
    <>
      {RenderSections({
        sections: sections as Section[],
        home: renderHome,
        adverts,
        saved,
        mode: "page",
      })}
    </>
  );
}
