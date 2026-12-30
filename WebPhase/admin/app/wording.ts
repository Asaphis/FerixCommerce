/**
 * The console speaks shop, not code.
 *
 * Every value below is a stored identifier — `flash_sale`, `deal_cards`, `rows`.
 * Those belong in the database, never on a screen an operator has to read. This is
 * the one place they are turned into words a shopkeeper already uses, so a new
 * screen cannot invent its own vocabulary.
 */

export const STYLE_NAME: Record<string, string> = {
  standard: "Normal product card",
  flash_sale: "Discount cards with a countdown",
  deal_cards: "Discount cards, wide",
  rows: "One product per row",
  new_arrivals: "New arrivals card",
  sale: "Sale card",
  featured: "Featured card",
};

export const SOURCE_NAME: Record<string, string> = {
  assigned: "Chosen by hand",
  trending: "Trending — filled by the system",
  best_sellers: "Best sellers — filled by the system",
  newest_arrivals: "New arrivals — filled by the system",
  new_arrivals: "New arrivals — filled by the system",
  on_sale: "Everything on offer — filled by the system",
  category: "One department — filled by the system",
  collection: "One collection — filled by the system",
  related: "Related products — filled by the system",
};

export const styleName = (key?: string | null) => STYLE_NAME[String(key ?? "")] || "Normal product card";
export const sourceName = (key?: string | null) => SOURCE_NAME[String(key ?? "")] || "Chosen by hand";
