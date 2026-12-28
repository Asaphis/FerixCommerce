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

  return wrap(
    <>
      <div className="pv-h">{section.title || section.type}</div>
      <div className="pv-slot" style={{ marginTop: 5 }}>{section.type}</div>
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

  function addSection(entry: Any) {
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
  if (isExplore) {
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
                        </div>
                      ))}
                      <button className="slide add" onClick={() => setPicking({ for: "slide" })}>+</button>
                    </div>
                    <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 5 }}>
                      They slide on the shop. The ★ picture is the one that shows first.
                    </div>
                  </div>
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
                <button key={entry.id} className="row" style={{ borderRadius: 12, border: "1px solid var(--line)", marginBottom: 6 }}
                  onClick={() => addSection(entry)}>
                  <div className="t"><b>{entry.label}</b><span style={{ whiteSpace: "normal" }}>{entry.hint}</span></div>
                  <div className="r">Add</div>
                </button>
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
