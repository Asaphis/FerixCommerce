"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as A from "./api";
import { Sheet, useData, useToast } from "./console";

type Any = Record<string, any>;

/** What a section is called in the owner's language. Never the type code. */
const TYPE_LABEL: Record<string, string> = {
  hero_banner: "Big banner",
  hero_slim: "Short banner",
  promo_strip: "Message strip",
  category_grid: "Department tiles",
  product_grid: "Product row",
  product_carousel: "Product row",
  brand_carousel: "Brand row",
  featured_stores: "Stores",
  promo_slots: "Advert slots",
  footer: "Closing note",
  product_gallery: "Product pictures",
  buy_box: "Buy box",
  delivery_block: "Delivery and returns",
  reviews: "Reviews",
};
const labelFor = (section: Any) =>
  (section.title && String(section.title).trim()) ||
  TYPE_LABEL[section.type] ||
  "Section";
const kindFor = (section: Any) => TYPE_LABEL[section.type] || "";

/** Every picture the owner can pick from: uploaded ones first, then the ones already in use. */
function useLibrary() {
  const media = useData("/admin/media");
  const cats = useData("/admin/catalog/categories");
  const brands = useData("/admin/cms/brands");
  const products = useData("/admin/catalog/products?limit=100");

  const photos = useMemo(() => {
    const all: string[] = [];
    (media.data?.assets || []).forEach((m: Any) => m.url && all.push(m.url));
    (cats.data?.categories || []).forEach((c: Any) => c.image && all.push(c.image));
    (brands.data?.brands || []).forEach((b: Any) => b.logo && all.push(b.logo));
    (products.data?.products || []).forEach((p: Any) => {
      if (p.image) all.push(p.image);
      (p.images || []).forEach((src: string) => src && all.push(src));
    });
    return Array.from(new Set(all));
  }, [media.data, cats.data, brands.data, products.data]);

  return {
    photos,
    products: products.data?.products || [],
    categories: cats.data?.categories || [],
    brands: brands.data?.brands || [],
    reload: () => { media.reload(); cats.reload(); brands.reload(); products.reload(); },
  };
}

/* ── the live picture of one section ───────────────────────────── */

function Preview({ section, lib, selected, onSelect }: {
  section: Any; lib: Any; selected: boolean; onSelect: () => void;
}) {
  const first = section.slides?.[0]?.src || section.bannerUrl || "";
  const wrap = (inner: React.ReactNode) => (
    <div className={"pv" + (selected ? " sel" : "")} onClick={onSelect}>
      <span className="tag">Editing</span>
      {inner}
    </div>
  );

  if (section.type === "hero_banner" || section.type === "hero_slim") {
    return wrap(
      <div className="pv-hero">
        {first ? <img src={A.photo(first)} alt="" /> : null}
        <div className="sc" />
        <div className="txt">
          <b>{section.title || "Your headline"}</b>
          {section.subtitle ? <span>{section.subtitle}</span> : null}
          {section.ctaLabel ? <span style={{ color: "#f5a623", fontWeight: 800 }}>{section.ctaLabel}</span> : null}
          {(section.slides || []).length > 1 ? (
            <div className="pv-dots">
              {(section.slides || []).map((_: Any, i: number) => (
                <i key={i} className={i === 0 ? "on" : ""} />
              ))}
            </div>
          ) : null}
        </div>
      </div>,
    );
  }

  if (section.type === "promo_strip") {
    return wrap(<div className="pv-strip">{section.message || "Your message"}</div>);
  }

  if (section.type === "category_grid") {
    const cats = (lib.categories || []).slice(0, Number(section.limit) || 6);
    return wrap(
      <>
        <div className="pv-h">{section.title || "Departments"}</div>
        <div className="pv-cats" style={{ marginTop: 5 }}>
          {cats.map((c: Any) => (
            <div key={c.id}><img src={A.photo(c.image)} alt="" /><span>{c.name}</span></div>
          ))}
        </div>
      </>,
    );
  }

  if (section.type === "brand_carousel") {
    const brands = (lib.brands || []).slice(0, Number(section.limit) || 8);
    return wrap(
      <>
        <div className="pv-h">{section.title || "Brands"}</div>
        <div className="pv-brands" style={{ marginTop: 5 }}>
          {brands.map((b: Any) => (
            <div key={b.id}><img src={A.photo(b.logo)} alt="" /></div>
          ))}
        </div>
      </>,
    );
  }

  if (section.type === "product_grid" || section.type === "product_carousel") {
    const items = (lib.products || []).slice(0, Number(section.limit) || 4);
    return wrap(
      <>
        <div className="pv-h">{section.title || "Products"}</div>
        <div className="pv-prods" style={{ marginTop: 5 }}>
          {items.map((p: Any) => (
            <div className="pv-prod" key={p.id}>
              <img src={A.photo(p.image)} alt="" />
              <b>{p.title}</b>
              <span>{A.money(p.price)}</span>
            </div>
          ))}
        </div>
      </>,
    );
  }

  /* ── The written blocks ───────────────────────────────────────────────
     Privacy, Terms, Returns, Shipping, FAQ, Help, About and Contact are made
     of these. Until now every one of them fell through to the grey box below,
     which printed the block's internal name — so a policy of twelve paragraphs
     previewed as twelve boxes called "rich_text". Each one now draws what it
     actually holds, in the shape the shop uses. */
  const lines = (value: Any): string[] =>
    Array.isArray(value)
      ? value.map((row: Any) => String(row ?? "")).filter(Boolean)
      : String(value ?? "").split("\n").map((row) => row.trim()).filter(Boolean);

  const bodyParas = (value: Any): string[] =>
    Array.isArray(value)
      ? value.map((row: Any) => String(row ?? "")).filter(Boolean)
      : String(value ?? "").split(/\n{2,}/).map((row) => row.trim()).filter(Boolean);

  const kicker = (text?: string) =>
    text ? (
      <div style={{ fontSize: 8.5, letterSpacing: ".1em", textTransform: "uppercase",
        color: "#9a8f7f", fontWeight: 700, marginBottom: 2 }}>{text}</div>
    ) : null;

  const para = { fontSize: 10, lineHeight: 1.65, color: "#4a443c", margin: "4px 0 0" } as React.CSSProperties;

  if (section.type === "rich_text") {
    const paras = bodyParas(section.body);
    const bullets = lines(section.bullets);
    return wrap(
      <>
        {kicker(section.kicker)}
        <div className="pv-h">{section.title || "Your heading"}</div>
        {paras.length ? (
          paras.map((text, i) => <p key={i} style={para}>{text}</p>)
        ) : (
          <div className="pv-slot" style={{ marginTop: 5 }}>no words yet</div>
        )}
        {bullets.length ? (
          <ul style={{ margin: "6px 0 0", paddingLeft: 16, fontSize: 10, lineHeight: 1.7, color: "#4a443c" }}>
            {bullets.map((row, i) => <li key={i}>{row}</li>)}
          </ul>
        ) : null}
      </>
    );
  }

  if (section.type === "steps") {
    const items = lines(section.items);
    return wrap(
      <>
        {kicker(section.kicker)}
        <div className="pv-h">{section.title || "Numbered steps"}</div>
        {items.length ? (
          <ol style={{ margin: "5px 0 0", paddingLeft: 0, listStyle: "none",
            fontSize: 10, lineHeight: 1.6, color: "#4a443c" }}>
            {items.map((row, i) => (
              <li key={i} style={{ display: "flex", gap: 7, padding: "3px 0" }}>
                <span style={{ flex: "0 0 14px", height: 14, borderRadius: 99, background: "#efe7da",
                  fontSize: 8, fontWeight: 800, display: "grid", placeItems: "center" }}>{i + 1}</span>
                <span>{row}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="pv-slot" style={{ marginTop: 5 }}>no steps yet</div>
        )}
      </>
    );
  }

  if (section.type === "faq_list") {
    const items = lines(section.items);
    return wrap(
      <>
        {kicker(section.kicker)}
        <div className="pv-h">{section.title || "Questions"}</div>
        {items.length ? (
          items.map((row, i) => (
            <div key={i} style={{ borderTop: i ? "1px solid #eee7db" : "none", padding: "5px 0",
              fontSize: 10, color: "#4a443c", display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{row}</span>
              <span style={{ color: "#b3a795" }}>+</span>
            </div>
          ))
        ) : (
          <div className="pv-slot" style={{ marginTop: 5 }}>no questions yet</div>
        )}
      </>
    );
  }

  if (section.type === "links") {
    const items = lines(section.items);
    return wrap(
      <>
        <div className="pv-h">{section.title || "Links and buttons"}</div>
        {bodyParas(section.body).map((text, i) => <p key={i} style={para}>{text}</p>)}
        {items.length ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7 }}>
            {items.map((row, i) => (
              <span key={i} style={{ fontSize: 9.5, fontWeight: 700, padding: "4px 9px", borderRadius: 99,
                background: i === 0 ? "#1d1d1f" : "#fff", color: i === 0 ? "#fff" : "#3d372f",
                border: "1px solid " + (i === 0 ? "#1d1d1f" : "#ded5c7") }}>{row}</span>
            ))}
          </div>
        ) : (
          <div className="pv-slot" style={{ marginTop: 5 }}>no buttons yet</div>
        )}
      </>
    );
  }

  if (section.type === "contact_form") {
    return wrap(
      <>
        <div className="pv-h">{section.title || "Contact form"}</div>
        {bodyParas(section.body).map((text, i) => <p key={i} style={para}>{text}</p>)}
        <div style={{ display: "grid", gap: 5, marginTop: 7, opacity: .75 }}>
          {["Your name", "Email address", "Order number (optional)"].map((label) => (
            <div key={label} style={{ height: 20, borderRadius: 6, border: "1px solid #e2d9ca",
              background: "#fff", fontSize: 8.5, color: "#b0a595", display: "flex",
              alignItems: "center", padding: "0 7px" }}>{label}</div>
          ))}
          <div style={{ height: 34, borderRadius: 6, border: "1px solid #e2d9ca", background: "#fff",
            fontSize: 8.5, color: "#b0a595", padding: "5px 7px" }}>How can we help?</div>
          <div style={{ height: 20, borderRadius: 6, background: "#1d1d1f", color: "#fff",
            fontSize: 8.5, fontWeight: 700, display: "grid", placeItems: "center" }}>Send message</div>
        </div>
      </>
    );
  }

  if (section.type === "closing_note") {
    return wrap(
      <p style={{ ...para, textAlign: "center", fontSize: 9.5 }}>
        {section.body || section.title || "Closing note"}
      </p>
    );
  }

  /* ── The product page's fixed blocks ──────────────────────────────────
     These hold no words of their own: they draw whatever product the visitor
     opened. The preview shows that with the first product in your catalogue, so
     you can see the shape rather than a placeholder. */
  const sample: Any = (lib.products || [])[0];

  if (section.type === "product_gallery") {
    const shots = (sample?.images || [sample?.image]).filter(Boolean).slice(0, 3);
    return wrap(
      <>
        <div style={{ height: 92, borderRadius: 8, background: "#f5f1ea", overflow: "hidden" }}>
          {shots[0] ? <img src={A.photo(shots[0])} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
          {shots.map((src: string, i: number) => (
            <img key={i} src={A.photo(src)} alt=""
              style={{ width: 26, height: 26, borderRadius: 5, objectFit: "cover",
                border: i === 0 ? "1.5px solid #1d1d1f" : "1px solid #e5ddd0" }} />
          ))}
        </div>
      </>
    );
  }

  if (section.type === "buy_box") {
    return wrap(
      <>
        <div className="pv-h" style={{ fontSize: 12 }}>{sample?.title || "Product name"}</div>
        <div style={{ fontSize: 12, fontWeight: 800, marginTop: 2 }}>{sample ? A.money(sample.price) : "—"}</div>
        <div style={{ fontSize: 9, color: "#7a7183", marginTop: 1 }}>
          {sample?.stock != null ? `${sample.stock} in stock` : "stock from the product"}
        </div>
        <div style={{ height: 22, borderRadius: 6, background: "#1d1d1f", color: "#fff", fontSize: 9,
          fontWeight: 700, display: "grid", placeItems: "center", marginTop: 6 }}>Add to cart</div>
        <div style={{ height: 22, borderRadius: 6, border: "1px solid #ded5c7", background: "#fff",
          fontSize: 9, fontWeight: 700, display: "grid", placeItems: "center", marginTop: 4 }}>Save for later</div>
      </>
    );
  }

  if (section.type === "delivery_block") {
    return wrap(
      <>
        <div className="pv-h" style={{ fontSize: 11 }}>Delivery and returns</div>
        <div style={{ fontSize: 9.5, color: "#4a443c", marginTop: 4, lineHeight: 1.6 }}>
          Dispatched from the seller’s location · tracked · returns per the returns policy.
        </div>
      </>
    );
  }

  if (section.type === "reviews") {
    return wrap(
      <>
        <div className="pv-h" style={{ fontSize: 11 }}>Reviews</div>
        <div style={{ fontSize: 9.5, color: "#4a443c", marginTop: 4, lineHeight: 1.6 }}>
          Shown only once a product has one. A product with no reviews draws nothing here.
        </div>
      </>
    );
  }

  /* Anything still not drawn says so plainly rather than pretending. */
  return wrap(
    <>
      <div className="pv-h">{section.title || section.type}</div>
      <div className="pv-slot" style={{ marginTop: 5 }}>{section.type} — not drawn in preview</div>
    </>,
  );
}

/* ── Explore, drawn the same way the homepage is ─────────────────
   The homepage editor shows the blocks, a live picture of the page and the
   fields for whatever is selected. Explore is built the same way here: the
   header and the four bands as a list, a preview that uses the real catalogue,
   and the controls for one thing at a time. */

function ExplorePreview({
  blocks, settings, lib, selected, onSelect,
}: {
  blocks: Any[]; settings: Any; lib: Any; selected: string; onSelect: (id: string) => void;
}) {
  const products: Any[] = lib.products || [];
  const cats: Any[] = lib.categories || [];
  const feature = products[0];
  const visible = blocks.filter((band: Any) => band.visible !== false);
  const count = Math.min(Number(settings?.perPage) || 24, 8);

  const wrap = (id: string, inner: React.ReactNode) => (
    <div className={"pv" + (selected === id ? " sel" : "")} onClick={() => onSelect(id)}>
      <span className="tag">Editing</span>
      {inner}
    </div>
  );

  const head = (band: Any) => (
    <>
      <div className="pv-h">{band.title || band.id}</div>
      {band.label ? (
        <div style={{ fontSize: 9, letterSpacing: ".08em", textTransform: "uppercase",
          color: "#8a7f74", marginTop: 1 }}>{band.label}</div>
      ) : null}
    </>
  );

  return (
    <>
      {wrap("page_header", (
        <div style={{ padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.02em" }}>
                {settings?.heading || "Explore"}
              </div>
              <div style={{ fontSize: 9.5, color: "#8a7f74", marginTop: 2 }}>
                {settings?.intro ? settings.intro + " · " : ""}
                {products.length} products · {cats.length} departments
              </div>
            </div>
            {settings?.showFilters === false ? null : (
              <span style={{ fontSize: 9.5, border: "1px solid #ddd5c9", borderRadius: 99,
                padding: "3px 8px", color: "#5b5347" }}>Filters</span>
            )}
          </div>
          <div style={{ marginTop: 8, height: 26, borderRadius: 8, background: "#f1ece4",
            border: "1px solid #e6ded1", display: "flex", alignItems: "center",
            padding: "0 8px", fontSize: 9.5, color: "#a99e8f" }}>
            Search products, brands, stores
          </div>
        </div>
      ))}

      {visible.map((band: Any) => {
        if (band.id === "top_pick") {
          return (
            <div key={band.id}>
              {wrap(band.id, (
                <>
                  {head(band)}
                  {feature ? (
                    <div style={{ display: "flex", gap: 8, marginTop: 6, padding: "0 2px" }}>
                      <img src={A.photo(feature.image)} alt=""
                        style={{ width: 62, height: 62, objectFit: "cover", borderRadius: 8 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700 }}>{feature.title}</div>
                        <div style={{ fontSize: 10, color: "#8a7f74" }}>{A.money(feature.price)}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="pv-slot" style={{ marginTop: 6 }}>no products yet</div>
                  )}
                </>
              ))}
            </div>
          );
        }
        if (band.id === "categories") {
          return (
            <div key={band.id}>
              {wrap(band.id, (
                <>
                  {head(band)}
                  <div className="pv-cats" style={{ marginTop: 5 }}>
                    {cats.slice(0, 6).map((c: Any) => (
                      <div key={c.id}><img src={A.photo(c.image)} alt="" /><span>{c.name}</span></div>
                    ))}
                  </div>
                </>
              ))}
            </div>
          );
        }
        if (band.id === "recommendation") {
          return (
            <div key={band.id}>
              {wrap(band.id, (
                <>
                  {head(band)}
                  <div className="pv-prods" style={{ marginTop: 5 }}>
                    {products.slice(0, 3).map((p: Any) => (
                      <div className="pv-prod" key={p.id}>
                        <img src={A.photo(p.image)} alt="" />
                        <b>{p.title}</b>
                        <span>{A.money(p.price)}</span>
                      </div>
                    ))}
                  </div>
                </>
              ))}
            </div>
          );
        }
        return (
          <div key={band.id}>
            {wrap(band.id, (
              <>
                {head(band)}
                <div className="pv-prods" style={{ marginTop: 5 }}>
                  {products.slice(0, count > 3 ? 3 : count).map((p: Any) => (
                    <div className="pv-prod" key={p.id}>
                      <img src={A.photo(p.image)} alt="" />
                      <b>{p.title}</b>
                      <span>{A.money(p.price)}</span>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 9, color: "#8a7f74", marginTop: 4 }}>
                  {count} a page · sorted {settings?.defaultSort || "relevance"}
                </div>
              </>
            ))}
          </div>
        );
      })}

      {visible.length === 0 ? (
        <div style={{ color: "#8a7f74", fontSize: 10, textAlign: "center", padding: 24 }}>
          Every band is switched off.
        </div>
      ) : null}
    </>
  );
}

/* ── one control per field the backend declares ────────────────── */

function Field({ field, section, onChange }: {
  field: Any; section: Any; onChange: (key: string, value: any) => void;
}) {
  const value = section[field.key];
  const kind = field.kind || "text";

  if (kind === "toggle") {
    const on = value === true || value === "true";
    return (
      <div className="field" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={{ marginBottom: 2 }}>{field.label}</label>
          {field.hint ? <div style={{ fontSize: 10.5, color: "var(--muted)" }}>{field.hint}</div> : null}
        </div>
        <div className={"toggle " + (on ? "on" : "")} onClick={() => onChange(field.key, !on)} />
      </div>
    );
  }

  if (kind === "list") {
    const rows: Any[] = Array.isArray(value) ? value : [];
    const sub: Array<[string, string]> = field.items || [["title", "Title"], ["body", "Text"]];
    const setRows = (next: Any[]) => onChange(field.key, next);
    return (
      <div className="field">
        <label>{field.label}</label>
        {field.hint ? <div style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 6 }}>{field.hint}</div> : null}
        {rows.map((row, i) => (
          <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 8, marginBottom: 8 }}>
            <div style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 4 }}>
              {String(i + 1).padStart(2, "0")}
            </div>
            {sub.map(([key, label]) => (
              <input key={key} className="input" placeholder={label} value={row?.[key] ?? ""}
                style={{ marginBottom: 6 }}
                onChange={(e) => {
                  const next = [...rows];
                  next[i] = { ...next[i], [key]: e.target.value };
                  setRows(next);
                }} />
            ))}
            <button className="btn" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button className="btn" onClick={() => setRows([...rows, {}])}>+ Add one</button>
      </div>
    );
  }

  if (kind === "choice") {
    const options: Any[] = field.options || [];
    return (
      <div className="field">
        <label>{field.label}</label>
        <select className="select" value={value ?? field.default ?? ""}
          onChange={(e) => onChange(field.key, e.target.value)}>
          {options.map((o: Any) => {
            const v = o.value ?? o.id ?? o;
            const l = o.label ?? o.name ?? String(v);
            return <option key={String(v)} value={String(v)}>{l}</option>;
          })}
        </select>
      </div>
    );
  }

  if (kind === "color") {
    return (
      <div className="field">
        <label>{field.label}</label>
        <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
          <input type="color" value={value || "#ffffff"} onChange={(e) => onChange(field.key, e.target.value)}
            style={{ width: 44, height: 38, border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />
          <input className="input" value={value || ""} onChange={(e) => onChange(field.key, e.target.value)} />
        </div>
      </div>
    );
  }

  const long = field.long === true;
  return (
    <div className="field">
      <label>{field.label}</label>
      {long ? (
        <textarea className="area" value={value ?? ""} onChange={(e) => onChange(field.key, e.target.value)} />
      ) : (
        <input className="input" inputMode={kind === "number" ? "decimal" : undefined}
          value={value ?? ""} onChange={(e) => onChange(field.key, e.target.value)} />
      )}
      {field.hint ? <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 3 }}>{field.hint}</div> : null}
    </div>
  );
}

/* ── the page editor ──────────────────────────────────────────── */

export default function Editor({ id, go }: { id: string; go: (route: string) => void }) {
  const toast = useToast();
  const lib = useLibrary();
  const page = useData("/admin/cms/page?id=" + encodeURIComponent(id));
  const types = useData("/admin/cms/section-types");

  const [sections, setSections] = useState<Any[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [title, setTitle] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickingLayout, setPickingLayout] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<null | { for: "cover" | "slide" | "field"; key?: string }>(null);
  // Explore is not a stack of sections. Its own controls live here: a heading,
  // how many products a page, the sort, and the four bands it is built from.
  const [explore, setExplore] = useState<Any | null>(null);

  useEffect(() => {
    if (!page.data?.page) return;
    const rows = [...(page.data.page.sections || [])].sort((a: Any, b: Any) => (a.position || 0) - (b.position || 0));
    setSections(rows);
    setTitle(page.data.page.title || "");
    const isListing = page.data.page.documentType === "marketplace_explore";
    setSelected(isListing ? "page_header" : (rows[0]?.id || ""));
    setExplore(page.data.page.data?.settings || null);
    setDirty(false);
  }, [page.data]);

  const fieldsFor = useCallback((type: string): Any[] => {
    const map = types.data?.sectionFields || {};
    return map[type] || [];
  }, [types.data]);

  const current = sections.find((s) => s.id === selected) || null;

  function patchSection(next: Any) {
    setSections((rows) => rows.map((s) => (s.id === next.id ? next : s)));
    setDirty(true);
  }

  function change(key: string, value: any) {
    if (!current) return;
    patchSection({ ...current, [key]: value });
  }

  function move(index: number, by: number) {
    const next: Any[] = [...sections];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    const [row] = next.splice(index, 1);
    next.splice(to, 0, row);
    setSections(next.map((s, i) => ({ ...s, position: i })));
    setDirty(true);
  }

  function toggleVisible(section: Any) {
    patchSection({ ...section, visible: !(section.visible !== false) });
  }

  function removeSection(section: Any) {
    if (!window.confirm(`Remove "${section.title || section.type}" from this page?`)) return;
    const next: Any[] = sections.filter((s) => s.id !== section.id).map((s, i) => ({ ...s, position: i }));
    setSections(next);
    setSelected(next[0]?.id || "");
    setDirty(true);
  }

  /* Which dressing a product section can wear. Mirrors the backend's list: the
     console never invents a layout, it only offers the ones the shop can draw. */
  const PRODUCT_LAYOUTS = [
    { key: "standard", label: "Standard card", hint: "Grid card with the full Add bar." },
    { key: "rows", label: "List rows", hint: "One product per row. Recommendation." },
    { key: "flash_sale", label: "Flash sale", hint: "Timed campaign band with its own clock." },
    { key: "deal_cards", label: "Special deal", hint: "Deal cards with the countdown strip." },
    { key: "new_arrivals", label: "New arrival", hint: "Standard card, small add control." },
  ];

  function addSection(entry: Any, overrides: Any = {}) {
    const fields = fieldsFor(entry.type);
    const fresh: Any = {
      id: "sec_" + Math.random().toString(36).slice(2, 9),
      type: entry.type,
      position: sections.length,
      visible: true,
      title: entry.label,
    };
    fields.forEach((f: Any) => {
      if (f.default !== undefined && fresh[f.key] === undefined) fresh[f.key] = f.default;
    });
    if (entry.type === "hero_banner") fresh.slides = [];
    Object.assign(fresh, overrides);
    const next: Any[] = [...sections, fresh];
    setSections(next);
    setSelected(fresh.id);
    setAdding(false);
    setDirty(true);
    toast("Section added — now give it a picture and words");
  }

  const documentType = page.data?.page?.documentType || "";
  const isExplore = documentType === "marketplace_explore";

  /** Change one Explore control. Every edit keeps the page dirty until saved. */
  function setExploreField(key: string, value: unknown) {
    setExplore((row: Any) => ({ ...(row || {}), [key]: value }));
    setDirty(true);
  }

  /** Change one of the four bands: its label, its title, or whether it shows. */
  function setBand(id: string, key: string, value: unknown) {
    setExplore((row: Any) => {
      const bands = (row?.blocks || []).map((band: Any) =>
        band.id === id ? { ...band, [key]: value } : band);
      return { ...(row || {}), blocks: bands };
    });
    setDirty(true);
  }

  /** Move a band up or down; the shop reads them in position order. */
  function moveBand(index: number, by: number) {
    setExplore((row: Any) => {
      const bands = [...(row?.blocks || [])];
      const to = index + by;
      if (to < 0 || to >= bands.length) return row;
      const [moved] = bands.splice(index, 1);
      bands.splice(to, 0, moved);
      return { ...(row || {}), blocks: bands.map((band: Any, i: number) => ({ ...band, position: i + 1 })) };
    });
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    try {
      await A.api("/admin/cms/page", {
        method: "PATCH",
        body: JSON.stringify(isExplore ? { id, title, sections, settings: explore } : { id, title, sections }),
      });
      setDirty(false);
      toast("Saved — the shop shows this now");
      page.reload();
    } catch (err: any) {
      toast(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  /* slides */
  function addSlide(src: string) {
    if (!current) return;
    const slides = [...(current.slides || []), { kind: "image", src }];
    patchSection({ ...current, slides, bannerUrl: current.bannerUrl || src });
    setPicking(null);
  }
  function dropSlide(index: number) {
    if (!current) return;
    const slides = (current.slides || []).filter((_: Any, i: number) => i !== index);
    patchSection({ ...current, slides, bannerUrl: slides[0]?.src || "" });
  }
  /* How long this picture holds. The hero reads it; 7 seconds when unset. */
  function setSlideDuration(index: number, seconds: number) {
    if (!current) return;
    const slides = [...(current.slides || [])];
    slides[index] = { ...slides[index], duration: Math.max(1, Math.min(60, seconds)) };
    patchSection({ ...current, slides });
  }

  function makeCover(index: number) {
    if (!current) return;
    const slides = [...(current.slides || [])];
    const [row] = slides.splice(index, 1);
    slides.unshift(row);
    patchSection({ ...current, slides, bannerUrl: row.src });
  }

  const palette = types.data?.palette || [];
  const supportsSlides = current && (current.type === "hero_banner" || current.type === "hero_slim");

  if (page.loading) return <div className="empty"><b>Opening the page…</b></div>;
  if (page.error) return <div className="empty"><b>That page did not open</b>{page.error}</div>;

  /* ── Explore ─────────────────────────────────────────────────────────────
     Built the same way as the homepage: a list of what is on the page, a
     picture of the page using the real catalogue, and the controls for the one
     thing you have selected. */
  /* A page built from sections is edited like every other page. The old Explore
     screen edited a band list the storefront stopped reading, so it is kept only
     for a legacy document that has no sections yet. */
  if (isExplore && !(page.data?.page?.sections || []).length) {
    const bands: Any[] = [...(explore?.blocks || [])]
      .sort((a: Any, b: Any) => (a.position || 0) - (b.position || 0));
    const band = bands.find((row: Any) => row.id === selected) || null;
    const onHeader = selected === "page_header";
    const SORTS = [
      ["relevance", "Most relevant"], ["best", "Best selling"], ["new", "Newest"],
      ["price-asc", "Price: low to high"], ["price-desc", "Price: high to low"],
      ["rating", "Top rated"],
    ];
    const lbl: React.CSSProperties = { fontSize: 10, fontWeight: 700, letterSpacing: ".06em",
      textTransform: "uppercase", color: "var(--dim)", display: "block" };

    return (
      <>
        <div className="head">
          <div style={{ flex: 1, minWidth: 220 }}>
            <button className="btn ghost sm" onClick={() => go("pages")}>← All pages</button>
            <input
              className="input"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
              style={{ marginTop: 8, fontSize: 18, fontWeight: 800, height: 42, border: "1px solid transparent", background: "transparent", paddingLeft: 0 }}
            />
            <p>{bands.length + 1} blocks · the header and four bands · changes are live once you save</p>
          </div>
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button className="btn dark" onClick={save} disabled={saving || !dirty}>
              {saving ? <span className="spin" /> : null}
              {saving ? "Saving" : dirty ? "Save changes" : "Saved"}
            </button>
          </div>
        </div>

        <div className="ed">
          {/* the blocks on the page */}
          <div className="pane">
            <div className="ph">
              <b>Blocks on this page</b>
              <span style={{ fontSize: 10, color: "var(--dim)" }}>{bands.length + 1}</span>
            </div>
            <div className="slist">
              <div className={"sec-item" + (onHeader ? " on" : "")} onClick={() => setSelected("page_header")}>
                <span className="num">1</span>
                <span className="nm">Page header<span className="ty">always on top</span></span>
              </div>
              {bands.map((row: Any, i: number) => (
                <div key={row.id}
                  className={"sec-item" + (row.id === selected ? " on" : "") + (row.visible === false ? " off" : "")}
                  onClick={() => setSelected(row.id)}>
                  <span className="num">{i + 2}</span>
                  <span className="nm">{row.title || row.id}
                    {row.label ? <span className="ty">{row.label}</span> : null}
                  </span>
                  <button className="mini" onClick={(e) => { e.stopPropagation(); moveBand(i, -1); }}>↑</button>
                  <button className="mini" onClick={(e) => { e.stopPropagation(); moveBand(i, 1); }}>↓</button>
                  <button className="mini" title={row.visible === false ? "Show" : "Hide"}
                    onClick={(e) => { e.stopPropagation(); setBand(row.id, "visible", row.visible === false); }}>
                    {row.visible === false ? "◌" : "◉"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* the page as the shop draws it */}
          <div className="pane">
            <div className="ph"><b>What the shop will show</b></div>
            <div className="stage">
              <div className="viewport">
                <div className="vp-body">
                  <ExplorePreview blocks={bands} settings={explore || {}} lib={lib}
                    selected={selected} onSelect={setSelected} />
                </div>
              </div>
            </div>
          </div>

          {/* the controls for what is selected */}
          <div className="pane">
            <div className="ph"><b>{onHeader ? "Page header" : band ? (band.title || band.id) : "Nothing selected"}</b></div>
            <div className="props">
              {onHeader ? (
                <>
                  <div className="field">
                    <label style={lbl}>Heading</label>
                    <input className="input" value={explore?.heading || "Explore"}
                      onChange={(e) => setExploreField("heading", e.target.value)} />
                  </div>
                  <div className="field">
                    <label style={lbl}>Line under the heading</label>
                    <input className="input" value={explore?.intro || ""}
                      placeholder="Blank shows the product and store counts"
                      onChange={(e) => setExploreField("intro", e.target.value)} />
                  </div>
                  <div className="field">
                    <label style={lbl}>Products a page</label>
                    <input className="input" type="number" min={4} max={120}
                      value={explore?.perPage ?? 24}
                      onChange={(e) => setExploreField("perPage", Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label style={lbl}>Opens sorted by</label>
                    <select className="input" value={explore?.defaultSort || "relevance"}
                      onChange={(e) => setExploreField("defaultSort", e.target.value)}>
                      {SORTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label style={lbl}>Filter button</label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                      <input type="checkbox" checked={explore?.showFilters !== false}
                        onChange={(e) => setExploreField("showFilters", e.target.checked)} />
                      Show it above the results
                    </label>
                  </div>
                </>
              ) : band ? (
                <>
                  <div className="field">
                    <label style={lbl}>Small label</label>
                    <input className="input" value={band.label || ""}
                      onChange={(e) => setBand(band.id, "label", e.target.value)} />
                  </div>
                  <div className="field">
                    <label style={lbl}>Title</label>
                    <input className="input" value={band.title || ""}
                      onChange={(e) => setBand(band.id, "title", e.target.value)} />
                  </div>
                  <div className="field">
                    <label style={lbl}>Showing</label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                      <input type="checkbox" checked={band.visible !== false}
                        onChange={(e) => setBand(band.id, "visible", e.target.checked)} />
                      Draw this band on the shop
                    </label>
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 8, lineHeight: 1.6 }}>
                    Use the arrows on the left to move it up or down the page.
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.6 }}>
                  Pick a block on the left, or tap one in the picture.
                </p>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="head">
        <div style={{ flex: 1, minWidth: 220 }}>
          <button className="btn ghost sm" onClick={() => go("pages")}>← All pages</button>
          <input
            className="input"
            value={title}
            onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
            style={{ marginTop: 8, fontSize: 18, fontWeight: 800, height: 42, border: "1px solid transparent", background: "transparent", paddingLeft: 0 }}
          />
          <p>{sections.length} sections · changes are live once you save</p>
        </div>
        <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
          <button className="btn ghost" onClick={() => setAdding(true)}>+ Section</button>
          <button className="btn dark" onClick={save} disabled={saving || !dirty}>
            {saving ? <span className="spin" /> : null}
            {saving ? "Saving" : dirty ? "Save changes" : "Saved"}
          </button>
        </div>
      </div>

      <div className="ed">
        {/* sections */}
        <div className="pane">
          <div className="ph"><b>Sections</b><span style={{ fontSize: 10, color: "var(--dim)" }}>{sections.length}</span></div>
          <div className="slist">
            {sections.length === 0 ? (
              <div className="empty" style={{ padding: "20px 12px" }}>
                <b>Nothing yet</b>Add the first section.
              </div>
            ) : sections.map((s, i) => (
              <div key={s.id} className={"sec-item" + (s.id === selected ? " on" : "") + (s.visible === false ? " off" : "")}
                onClick={() => setSelected(s.id)}>
                <span className="num">{i + 1}</span>
                <span className="nm">{labelFor(s)}
                  {kindFor(s) && kindFor(s) !== labelFor(s)
                    ? <span className="ty">{kindFor(s)}</span> : null}
                </span>
                <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, -1); }}>↑</button>
                <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, 1); }}>↓</button>
                <button className="mini" onClick={(e) => { e.stopPropagation(); toggleVisible(s); }}>
                  {s.visible === false ? "◌" : "◉"}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* preview */}
        <div className="pane">
          <div className="ph"><b>What the shop will show</b></div>
          <div className="stage">
            <div className="viewport">
              <div className="vp-body">
                {sections.filter((s) => s.visible !== false).map((s) => (
                  <Preview key={s.id} section={s} lib={lib} selected={s.id === selected}
                    onSelect={() => setSelected(s.id)} />
                ))}
                {sections.filter((s) => s.visible !== false).length === 0 ? (
                  <div style={{ color: "#8a7f74", fontSize: 10, textAlign: "center", padding: 24 }}>
                    Nothing is showing yet.
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* fields */}
        <div className="pane">
          <div className="ph"><b>{current ? (current.title || current.type) : "Nothing selected"}</b></div>
          <div className="props">
            {!current ? (
              <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.6 }}>
                Pick a section on the left, or tap one in the picture.
              </p>
            ) : (
              <>
                {fieldsFor(current.type).map((f: Any) => (
                  <Field key={f.key} field={f} section={current} onChange={change} />
                ))}

                {supportsSlides ? (
                  <div className="field">
                    <label>Pictures in this banner</label>
                    <div className="slides">
                      {(current.slides || []).map((slide: Any, i: number) => (
                        <div key={i} className={"slide" + (i === 0 ? " cover" : "")} title="Tap x to remove">
                          <img src={A.photo(slide.src)} alt="" />
                          <span className="x" onClick={() => dropSlide(i)}>✕</span>
                          {i !== 0 ? (
                            <span className="x" style={{ left: 0, right: "auto", borderRadius: "0 0 6px 0" }}
                              onClick={() => makeCover(i)}>★</span>
                          ) : null}
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={Number(slide.duration ?? 7) || 7}
                            title="Seconds this banner stays on screen"
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => setSlideDuration(i, Number(event.target.value) || 7)}
                            style={{ position: "absolute", right: 3, bottom: 3, width: 40, fontSize: 10, padding: "1px 3px", borderRadius: 4, border: 0 }}
                          />
                        </div>
                      ))}
                      <button className="slide add" onClick={() => setPicking({ for: "slide" })}>+</button>
                    </div>
                    <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 5 }}>
                      They rotate on the shop, each for the seconds shown under it. The ★ picture shows first.
                    </div>
                  </div>
                ) : null}

                {/* Every product band gets the same list. */}
                {(current.type === "product_carousel"
                  || (current.type === "product_grid" && current.perPage === undefined)) ? (
                  <SectionProductsPanel
                    documentId={id}
                    section={current}
                    onChanged={() => { page.reload(); }}
                  />
                ) : null}

                <button className="btn danger full" style={{ marginTop: 10 }}
                  onClick={() => removeSection(current)}>
                  Remove this section
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {adding ? (
        <Sheet title="Add a section" sub="Pick what this band of the page should be." onClose={() => setAdding(false)}>
          {palette.map((group: Any) => (
            <div key={group.id} style={{ marginBottom: 12 }}>
              <div className="label" style={{ marginBottom: 6 }}>{group.label}</div>
              {(group.entries || []).map((entry: Any) => (
                <div key={entry.id} style={{ marginBottom: 6 }}>
                  <button className="row" style={{ borderRadius: 12, border: "1px solid var(--line)", width: "100%" }}
                    onClick={() => (entry.type === "product_carousel"
                      ? setPickingLayout(pickingLayout === entry.id ? "" : entry.id)
                      : addSection(entry))}>
                    <div className="t"><b>{entry.label}</b><span style={{ whiteSpace: "normal" }}>{entry.hint}</span></div>
                    <div className="r">{entry.type === "product_carousel" ? (pickingLayout === entry.id ? "Choose below" : "Choose layout") : "Add"}</div>
                  </button>
                  {/* The layout is the one thing you cannot change later without a
                      developer, so it is asked for here rather than buried in the
                      field list. Both are the same product card. */}
                  {entry.type === "product_carousel" && pickingLayout === entry.id ? (
                    <div style={{ display: "grid", gap: 6, margin: "6px 0 0 12px" }}>
                      {PRODUCT_LAYOUTS.map((layout) => (
                        <button key={layout.key} className="row" style={{ borderRadius: 10, border: "1px solid var(--line)" }}
                          onClick={() => addSection(entry, { presentation: layout.key, title: layout.label })}>
                          <div className="t"><b>{layout.label}</b><span style={{ whiteSpace: "normal" }}>{layout.hint}</span></div>
                          <div className="r">Add</div>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </Sheet>
      ) : null}

      {picking ? (
        <Sheet title="Choose a picture" sub="Tap one to use it. Upload more from Photos." onClose={() => setPicking(null)}>
          <div className="photogrid">
            {lib.photos.map((src: string) => (
              <button key={src} onClick={() => addSlide(src)}>
                <img src={A.photo(src)} alt="" />
              </button>
            ))}
          </div>
          {lib.photos.length === 0 ? (
            <div className="empty"><b>No pictures yet</b>Upload some in Photos first.</div>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}

/* ── what is in this section ────────────────────────────────────────────
   The one panel every product band shares. A curated band is a list of
   placements, and each placement may carry its own price - which is how Flash
   sale and Special deal can run a price and a percentage that belong to that
   band rather than to the product's own page. */
function SectionProductsPanel({ documentId, section, onChanged }: {
  documentId: string;
  section: Any;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<Any[]>([]);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!documentId || !section?.id) return;
    setLoading(true);
    try {
      const data = await A.api(
        `/admin/cms/section-products?id=${encodeURIComponent(documentId)}&section_id=${encodeURIComponent(section.id)}`,
      );
      setItems(data?.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [documentId, section?.id]);

  useEffect(() => { void load(); }, [load]);

  async function save(next: Any[]) {
    setBusy(true);
    try {
      await A.api("/admin/cms/section-products", {
        method: "PUT",
        body: JSON.stringify({
          id: documentId,
          sectionId: section.id,
          items: next.map((row) => ({
            productId: row.productId,
            price: Number(row.price) || 0,
            compareAt: Number(row.compareAt) || 0,
            quantity: Number(row.quantity) || 0,
            label: row.label || "",
            active: row.active !== false,
          })),
        }),
      });
      setItems(next);
      onChanged();
    } catch (err) {
      toast((err as Error)?.message || "Could not save those products", true);
    } finally {
      setBusy(false);
    }
  }

  async function search(text: string) {
    setQuery(text);
    if (text.trim().length < 2) { setResults([]); return; }
    try {
      const data = await A.api(`/admin/catalog/products?search=${encodeURIComponent(text.trim())}`);
      setResults((data?.products || data?.items || []).slice(0, 12));
    } catch { setResults([]); }
  }

  const off = (row: Any) => {
    const was = Number(row.compareAt) || Number(row.listPrice) || 0;
    const now = Number(row.price) || 0;
    return was && now && now < was ? Math.round((1 - now / was) * 100) : 0;
  };

  return (
    <div className="field" style={{ borderTop: "1px solid var(--line)", paddingTop: 12, marginTop: 4 }}>
      <label>Products in this section</label>
      <div style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 8, lineHeight: 1.45 }}>
        {loading ? "Reading…" : items.length
          ? `${items.length} placed. A price here wins over the product's own price.`
          : "Nothing placed yet — so this band draws nothing until you add a product."}
      </div>

      {items.map((row, index) => (
        <div key={row.productId} style={{
          display: "grid", gridTemplateColumns: "30px 1fr auto", gap: 8, alignItems: "center",
          padding: "7px 0", borderBottom: "1px solid var(--line)",
        }}>
          <img src={A.photo(row.image || "")} alt="" style={{ width: 30, height: 30, borderRadius: 5, objectFit: "cover" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {row.title}
            </div>
            <div style={{ display: "flex", gap: 5, marginTop: 4, alignItems: "center" }}>
              <input type="number" placeholder="price" value={row.price || ""}
                onChange={(e) => setItems((rows) => rows.map((r, i) => i === index ? { ...r, price: e.target.value } : r))}
                onBlur={() => void save(items)}
                style={{ width: 66, fontSize: 11, padding: "3px 5px" }} />
              <input type="number" placeholder="was" value={row.compareAt || ""}
                onChange={(e) => setItems((rows) => rows.map((r, i) => i === index ? { ...r, compareAt: e.target.value } : r))}
                onBlur={() => void save(items)}
                style={{ width: 66, fontSize: 11, padding: "3px 5px" }} />
              {off(row) ? <span style={{ fontSize: 10.5, fontWeight: 700, color: "#B23F1B" }}>{off(row)}% off</span> : null}
            </div>
          </div>
          <div style={{ display: "flex", gap: 2 }}>
            <button className="btn mut" style={{ padding: "2px 6px" }} disabled={index === 0}
              onClick={() => { const n = [...items]; [n[index - 1], n[index]] = [n[index], n[index - 1]]; void save(n); }}>↑</button>
            <button className="btn mut" style={{ padding: "2px 6px" }} disabled={index === items.length - 1}
              onClick={() => { const n = [...items]; [n[index + 1], n[index]] = [n[index], n[index + 1]]; void save(n); }}>↓</button>
            <button className="btn mut" style={{ padding: "2px 6px" }}
              onClick={() => void save(items.filter((_, i) => i !== index))}>✕</button>
          </div>
        </div>
      ))}

      <button className="btn full" style={{ marginTop: 8 }} disabled={busy} onClick={() => setPicking(true)}>
        + Add a product
      </button>

      {picking ? (
        <div style={{ marginTop: 8, border: "1px solid var(--line)", borderRadius: 10, padding: 8 }}>
          <input autoFocus placeholder="Search the catalogue…" value={query}
            onChange={(e) => void search(e.target.value)}
            style={{ width: "100%", padding: "6px 8px", fontSize: 12, marginBottom: 6 }} />
          <div style={{ maxHeight: 200, overflow: "auto" }}>
            {results.map((p: Any) => (
              <button key={p.id} className="row" style={{ border: 0, width: "100%", padding: "5px 2px" }}
                onClick={() => {
                  const next = [...items, {
                    productId: p.id, title: p.title, image: (p.images || [])[0],
                    listPrice: p.price, price: p.price, compareAt: 0, quantity: 0, label: "",
                  }];
                  void save(next);
                  setPicking(false); setQuery(""); setResults([]);
                }}>
                <div className="t"><b style={{ fontSize: 11.5 }}>{p.title}</b></div>
                <div className="r" style={{ fontSize: 11 }}>{p.price ? `$${p.price}` : ""}</div>
              </button>
            ))}
            {query.trim().length >= 2 && !results.length ? (
              <div style={{ fontSize: 11, color: "var(--muted)", padding: 6 }}>Nothing matched that.</div>
            ) : null}
          </div>
          <button className="btn mut full" style={{ marginTop: 4 }} onClick={() => { setPicking(false); setResults([]); setQuery(""); }}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  );
}
