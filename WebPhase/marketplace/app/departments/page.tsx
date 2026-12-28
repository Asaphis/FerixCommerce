import { getCategories } from "@/lib/api";
import { BoardDepartmentCard } from "@/components/ferix/board";
import { PageBand } from "@/components/ferix/marks";
import { PageSections, listingText } from "@/components/ferix/page-sections";

export const metadata = {
  title: "Departments — Ferixas",
  description: "Browse every department available on the Ferixas marketplace.",
};

export default async function DepartmentsPage() {
  const { categories } = await getCategories().catch(() => ({ categories: [] }));
  /* The heading and intro come from this page's console entry; the wording below
     is only the fallback for a blank field. */
  const text = await listingText("marketplace_departments", {
    heading: "All departments",
    intro: "Every department the marketplace team has published. A department can appear here before its first products go live.",
  });
  const tiles = categories.filter(
    (category) => category.showAsTile !== false && String(category.showAsTile) !== "false",
  );

  return (
    <main className="fxb-root">
      {/* bands the owner adds in the console, above the departments */}
      <PageSections pageType="marketplace_departments" />
      <PageBand
        eyebrow="Shop by department"
        title={text.heading}
        body={text.intro}
        aside={
          <div className="rounded-[14px] border border-line-warm bg-bone px-5 py-3.5 text-center">
            <p className="font-display text-[22px] font-bold leading-none text-ember">{tiles.length}</p>
            <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">Departments</p>
          </div>
        }
      />

      <div className="mx-auto max-w-[1440px] px-3 sm:px-4 lg:px-12 py-7 lg:px-6 lg:py-10">
        {tiles.length ? (
          <div className="fxb-offers" style={{ padding: 0 }}>
            {tiles.map((category) => (
              <BoardDepartmentCard key={category.slug} category={category} />
            ))}
          </div>
        ) : (
          <p className="rounded-[16px] border border-dashed border-line-warm bg-panel px-4 py-10 text-center text-[13px] text-ink-soft">
            Departments will appear here when they are added by the marketplace team.
          </p>
        )}
      </div>
    </main>
  );
}
