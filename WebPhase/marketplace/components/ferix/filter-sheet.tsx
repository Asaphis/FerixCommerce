"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X } from "lucide-react";

/**
 * The filter control on Explore.
 *
 * On a phone a filter rail beside the results is unusable — it takes half the
 * width and pushes the grid into a sliver. The button opens the same panel in a
 * sheet instead, over the results, and the results stay full width behind it.
 *
 * The panel is passed in as children, so the server keeps ownership of the
 * filters and their current state; this component only owns open/closed.
 */
export function FilterSheet({
  children,
  activeCount = 0,
}: {
  children: React.ReactNode;
  activeCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.documentElement.classList.add("fxb-sheet-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = previous;
      document.documentElement.classList.remove("fxb-sheet-open");
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={activeCount ? `Filters, ${activeCount} active` : "Filters"}
        className="fxb-filter-btn"
      >
        <SlidersHorizontal width={17} height={17} />
        {activeCount ? <span className="fxb-filter-count">{activeCount}</span> : null}
      </button>

      {mounted && open
        ? createPortal(
            <div className="fxb-sheet-root" role="dialog" aria-modal="true" aria-label="Filters">
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setOpen(false)}
                className="fxb-sheet-scrim"
              />
              <div className="fxb-sheet" style={{ maxHeight: "72dvh" }}>
                <div className="fxb-sheet-grab" aria-hidden="true">
                  <i />
                </div>
                <div className="fxb-sheet-head">
                  <b>Filters</b>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close filters"
                    className="fxb-sheet-close"
                  >
                    <X width={18} height={18} />
                  </button>
                </div>
                <div className="fxb-sheet-body" style={{ padding: "0 16px 16px" }}>
                  {children}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
