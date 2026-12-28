import type { ReactNode } from "react";
import { getCataloguePage, getHome, listAdverts } from "@/lib/api";
import { savedIds } from "@/lib/data";
import {
  RenderSections,
  isSectionOn,
  sectionAnchor,
  sectionLabel,
  type HomePayload,
  type Section,
} from "@/components/ferix/render-sections";

/**
 * One rule for every information page, so a page can never lose its words.
 *
 * Before blocks exist, the page renders its own editorial body, which is the
 * fallback passed in as children.
 *
 * Once blocks exist they become the body — but the body only. The document
 * itself still belongs to the page: its title, its date, its introduction, its
 * contents rail and its footnote. That is what a written page is on every
 * platform that has one, and it is what went missing when blocks were first
 * extracted, leaving a policy page as a run of unrelated strips.
 */
export async function PageBody({
  pageType,
  document,
  children,
}: {
  pageType: string;
  /** The page's own frame. Without it, blocks render on their own. */
  document?: { title: string; updated?: string; intro?: string; note?: ReactNode };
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

  const blocks = RenderSections({
    sections: sections as Section[],
    home: renderHome,
    adverts,
    saved,
    mode: "page",
  });

  // No frame supplied: keep the old behaviour rather than invent a heading.
  if (!document) return <div className="pb-8">{blocks}</div>;

  // Only a block with a heading can be listed in the contents rail.
  const contents = (sections as Section[])
    .filter((section) => sectionLabel(section))
    .map((section) => ({ id: sectionAnchor(section), label: sectionLabel(section) }));

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-8 sm:px-4 lg:px-12 lg:py-10">
      <h1 className="font-display text-[26px] font-semibold leading-tight text-ink">{document.title}</h1>
      {document.updated ? (
        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">{document.updated}</p>
      ) : null}
      {document.intro ? (
        <p className="mt-3 max-w-[72ch] text-[13.5px] leading-relaxed text-ink-soft">{document.intro}</p>
      ) : null}

      <div className="mt-8 grid gap-10 lg:grid-cols-[210px_1fr]">
        {contents.length > 1 ? (
          <div className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-24">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">On this page</p>
              <ul className="mt-3 space-y-2 border-l border-line-warm pl-3">
                {contents.map((entry) => (
                  <li key={entry.id}>
                    <a
                      href={`#${entry.id}`}
                      className="block text-[12px] leading-snug text-ink-soft transition-colors hover:text-ember"
                    >
                      {entry.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        ) : null}

        <div className="max-w-[72ch]">
          {blocks}
          {document.note ? (
            <div className="mt-6 rounded-[3px] border border-line-warm bg-panel p-4">{document.note}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
