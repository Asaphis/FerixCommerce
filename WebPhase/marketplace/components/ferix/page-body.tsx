import type { ReactNode } from "react";
import { getCataloguePage, getHome, listAdverts } from "@/lib/api";
import { savedIds } from "@/lib/data";
import {
  RenderSections,
  isSectionOn,
  type HomePayload,
  type Section,
} from "@/components/ferix/render-sections";

/**
 * One rule for every information page, so a page can never lose its words.
 *
 * If the page has CMS blocks, they ARE the page — that is what "managed in the
 * console" means, and rendering the old editorial copy underneath as well would
 * print everything twice.
 *
 * If it has no blocks, or the API is unreachable, the page's own editorial copy
 * renders exactly as before. That is why this wrapper can be dropped onto a
 * page with no content moved yet: nothing changes until someone adds a block.
 */
export async function PageBody({
  pageType,
  children,
}: {
  pageType: string;
  children: ReactNode;
}) {
  const [page, home, saved] = await Promise.all([
    getCataloguePage(pageType).catch(() => null),
    getHome().catch(() => null),
    savedIds().catch(() => [] as string[]),
  ]);

  if (!page?.page || !home) return <>{children}</>;

  const sections = page.sections
    .filter((section) => section && isSectionOn(section.visible, true))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  if (!sections.length) return <>{children}</>;

  const advertSection = sections.find((section) => section.type === "promo_slots");
  const adverts = advertSection
    ? (await listAdverts(advertSection.placement || "home").catch(() => ({ adverts: [] }))).adverts
    : [];
  const renderHome = { ...home, placements: page.placements ?? {} } as unknown as HomePayload;

  return (
    <div className="pb-8">
      {RenderSections({
        sections: sections as Section[],
        home: renderHome,
        adverts,
        saved,
        mode: "page",
      })}
    </div>
  );
}
