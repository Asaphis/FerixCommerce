/**
 * The fallback accent, in one place.
 *
 * Components that colour themselves from content - a section, a store brand, a
 * product badge - need a colour when the content does not specify one. That
 * fallback was written out as a hex literal in nine files, which is how a
 * palette change misses half the product.
 *
 * This is the value of the amber token in `app/globals.css`; keep the two in
 * step, or read the token in CSS and pass it in.
 */
export const DEFAULT_ACCENT = "#f5a623";

/** Marks that carry no content colour at all - the logo, placeholder plates. */
export const DEFAULT_INK = "#14100d";
