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
  /* The product list's own controls. Explore is not only its bands: the list
     below them is part of the page, and leaving it out is why this screen used to
     show "1 section" against a shop page full of products. */
  const [listing, setListing] = useState<Any>({ heading: "", intro: "", perPage: 24, defaultSort: "relevance", blocks: [] });

  useEffect(() => {
    if (!page.data?.page) return;
    const rows = [...(page.data.page.sections || [])].sort((a: Any, b: Any) => (a.position || 0) - (b.position || 0));
    setSections(rows);
    const stored = page.data.page.data?.settings || {};
    setListing({
      heading: stored.heading ?? "",
      intro: stored.intro ?? "",
      perPage: stored.perPage ?? 24,
      defaultSort: stored.defaultSort ?? "relevance",
      blocks: stored.blocks ?? [],
    });
    setTitle(page.data.page.title || "");
    setSelected(rows[0]?.id || "");
    setDirty(false);
  }, [page.data]);

  const fieldsFor = useCallback((type: string): Any[] => {
    const map = types.data?.sectionFields || {};
    return map[type] || [];
  }, [types.data]);

  const current = sections.find((s) => s.id === selected) || null;
  /* Every page that draws a list owns that list's controls, not only Explore. The
     server sends which of them apply, so a directory page is never offered a sort
     order it has no grid for. */
  const caps: string[] = page.data?.page?.listCaps || [];
  const isListingPage = caps.length > 0;
  const hasProducts = caps.includes("products");
  const hasBlocks = caps.includes("blocks");
  const setList = (patch: Any) => { setListing((prev: Any) => ({ ...prev, ...patch })); setDirty(true); };
  const setBlock = (index: number, patch: Any) => {
    setListing((prev: Any) => {
      const blocks = [...(prev.blocks || [])];
      blocks[index] = { ...blocks[index], ...patch };
      return { ...prev, blocks };
    });
    setDirty(true);
  };
  const moveBlock = (index: number, direction: number) => {
    setListing((prev: Any) => {
      const blocks = [...(prev.blocks || [])];
      const target = index + direction;
      if (target < 0 || target >= blocks.length) return prev;
      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
      return { ...prev, blocks };
    });
    setDirty(true);
  };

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

  async function save() {
    setSaving(true);
    try {
      await A.api("/admin/cms/page", {
        method: "PATCH",
        body: JSON.stringify({ id, title, sections, settings: isListingPage ? listing : undefined }),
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

      {isListingPage ? (
        <div className="card" style={{ margin: "0 0 14px", padding: 14 }}>
          <div className="ph" style={{ marginBottom: 8 }}>
            <b>{hasProducts ? "The product list" : "The list on this page"}</b>
            <span style={{ fontSize: 10, color: "var(--dim)" }}>everything below the bands</span>
          </div>
          <p style={{ fontSize: 11.5, color: "var(--muted)", margin: "0 0 12px", whiteSpace: "normal" }}>
            {hasProducts
              ? "The products themselves come from your catalogue automatically. These controls decide how that list presents itself. Bands above the list are added as sections further down."
              : "What is listed here comes from what you created elsewhere, so there is nothing to retype. These controls decide only the heading and the line under it. Bands above the list are added as sections further down."}
          </p>
          <label style={{ display: "block", marginBottom: 10 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>Heading</span>
            <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 5 }}>
              Sits above the list. Leave it empty to keep the page's own wording.
            </span>
            <input value={listing.heading} onChange={(e) => setList({ heading: e.target.value })}
              placeholder="Leave empty for the page's own heading" />
          </label>
          <label style={{ display: "block", marginBottom: 10 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>Introduction</span>
            <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 5 }}>
              Optional sentence under the heading.
            </span>
            <textarea rows={2} value={listing.intro} onChange={(e) => setList({ intro: e.target.value })}
              placeholder="Everything we carry, from every seller." />
          </label>
          {hasBlocks ? (
          <div style={{ marginTop: 4, marginBottom: 12 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>Blocks on this page</span>
            <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 8 }}>
              Each block below is a section of the page. Rename them, move them, or switch one off.
            </span>
            {(listing.blocks || []).map((block: Any, index: number) => (
              <div key={block.type} style={{ display: "flex", alignItems: "flex-end", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                <label style={{ flex: "1 1 120px" }}>
                  <span style={{ display: "block", fontSize: 11, color: "var(--muted)", marginBottom: 3 }}>Small label</span>
                  <input value={block.eyebrow ?? ""} onChange={(e) => setBlock(index, { eyebrow: e.target.value })} />
                </label>
                <label style={{ flex: "1 1 120px" }}>
                  <span style={{ display: "block", fontSize: 11, color: "var(--muted)", marginBottom: 3 }}>Title</span>
                  <input value={block.title ?? ""} onChange={(e) => setBlock(index, { title: e.target.value })} />
                </label>
                <div style={{ display: "flex", gap: 4 }}>
                  <button type="button" className="btn ghost sm" disabled={index === 0} onClick={() => moveBlock(index, -1)} aria-label="Move up">↑</button>
                  <button type="button" className="btn ghost sm" disabled={index === (listing.blocks || []).length - 1} onClick={() => moveBlock(index, 1)} aria-label="Move down">↓</button>
                  <button type="button" className={block.visible === false ? "btn ghost sm" : "btn sm"}
                    onClick={() => setBlock(index, { visible: block.visible === false })}>
                    {block.visible === false ? "Hidden" : "Shown"}
                  </button>
                </div>
              </div>
            ))}
          </div>
          ) : null}
          {hasProducts ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <label style={{ flex: "1 1 150px" }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>Products per page</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 5 }}>4 to 96.</span>
              <input type="number" min={4} max={96} value={listing.perPage}
                onChange={(e) => setList({ perPage: Number(e.target.value) || 24 })} />
            </label>
            <label style={{ flex: "1 1 150px" }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginBottom: 3 }}>Sort by default</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 5 }}>
                Shoppers can still change it.
              </span>
              <select value={listing.defaultSort} onChange={(e) => setList({ defaultSort: e.target.value })}>
                <option value="relevance">Most relevant</option>
                <option value="best">Best selling</option>
                <option value="new">Newest</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
                <option value="rating">Top rated</option>
              </select>
            </label>
          </div>
          ) : null}
        </div>
      ) : null}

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
