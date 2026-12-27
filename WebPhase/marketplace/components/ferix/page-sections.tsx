import { getCataloguePage, getHome, listAdverts } from "@/lib/api";
import { savedIds } from "@/lib/data";
import {
  RenderSections,
  isSectionOn,
  type HomePayload,
  type Section,
} from "@/components/ferix/render-sections";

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
