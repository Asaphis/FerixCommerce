"use client";

import { styleName } from "./wording";

import { useEffect, useMemo, useState } from "react";
import * as A from "./api";

/* The product form the old console had, rebuilt on this one.
   Every field the server accepts is here — nothing is hidden to keep the screen
   short. Fields are grouped so a 25-field form reads as eight small decisions
   rather than one wall. */

const blank: any = {
  title: "", slug: "", sku: "", status: "draft", featured: false,
  category: "", brand: "", collections: [] as string[], tags: "",
  price: "", compareAt: "", stock: "", lowStockAt: "",
  description: "", bullets: "", images: [] as string[], variants: [] as any[],
  package_weight: "", package_dimensions: "", shipping_origin: "",
  shipping_amount: "", estimated_delivery_days: "",
  seoTitle: "", seoDescription: "",
};

function slugify(s: string) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function Field({ label, hint, children }: { label: string; hint?: string; children: any }) {
  return (
    <label className="field" style={{ display: "block", marginBottom: 14 }}>
      <span style={{ display: "block", fontWeight: 700, fontSize: 12.5, marginBottom: 3 }}>{label}</span>
      {hint && <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 6, whiteSpace: "normal" }}>{hint}</span>}
      {children}
    </label>
  );
}

function Group({ title, blurb, children }: { title: string; blurb: string; children: any }) {
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="ch"><b>{title}</b></div>
      <div className="cb" style={{ whiteSpace: "normal" }}>
        <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--muted)" }}>{blurb}</p>
        {children}
      </div>
    </div>
  );
}

export default function ProductForm({ product, onClose, onSaved }:
  { product?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!product?.id;
  const [f, setF] = useState<any>(() => ({ ...blank, ...(product || {}) }));
  const [cats, setCats] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [cols, setCols] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [dest, setDest] = useState<any[]>([]);
  const [placeMenu, setPlaceMenu] = useState(false);
  const [openPlace, setOpenPlace] = useState<string>("");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    A.api("/admin/catalog/categories").then((d: any) => setCats(d.categories || [])).catch(() => {});
    A.api("/admin/cms/brands").then((d: any) => setBrands(d.brands || [])).catch(() => {});
    A.api("/admin/catalog/collections").then((d: any) => setCols(d.collections || [])).catch(() => {});
    A.api("/admin/media").then((d: any) => setAssets(d.assets || [])).catch(() => {});
  }, []);

  /* Where this product appears. One row per section, per page — the same rows the
     section editor writes, read from the product's side. */
  useEffect(() => {
    const pid = (product as any)?.id;
    if (!pid) return;
    A.api(`/admin/cms/product-destinations?product_id=${encodeURIComponent(pid)}`)
      .then((d: any) => setDest(d.pages || []))
      .catch(() => setDest([]));
  }, [product]);

  function seats(): any[] {
    return [
      ...(Array.isArray(f.__seats) ? f.__seats : []),
      ...dest.flatMap((page: any) => page.sections
        .filter((row: any) => row.inSection)
        .map((row: any) => ({ documentId: page.documentId, sectionId: row.sectionId,
                              page: page.page, title: row.title,
                              price: row.price, compareAt: row.compareAt, label: row.label }))),
    ];
  }

  function toggleSeat(page: any, row: any, on: boolean) {
    set("__seats", [
      ...(Array.isArray(f.__seats) ? f.__seats.filter((x: any) =>
        !(x.documentId === page.documentId && x.sectionId === row.sectionId)) : []),
      ...(on ? [{ documentId: page.documentId, sectionId: row.sectionId,
                  page: page.page, title: row.title,
                  price: 0, compareAt: 0, label: "" }] : []),
    ]);
  }

  const seatState = (page: any, row: any) => {
    const pending = (Array.isArray(f.__seats) ? f.__seats : [])
      .find((x: any) => x.documentId === page.documentId && x.sectionId === row.sectionId);
    if (pending) return { on: true, row: pending };
    if (row.inSection) return { on: true, row };
    return { on: false, row: { price: 0, compareAt: 0, label: "" } };
  };

  function setSeat(page: any, row: any, patch: any) {
    const current = seatState(page, row).row;
    set("__seats", [
      ...(Array.isArray(f.__seats) ? f.__seats.filter((x: any) =>
        !(x.documentId === page.documentId && x.sectionId === row.sectionId)) : []),
      { ...current, ...patch, documentId: page.documentId, sectionId: row.sectionId },
    ]);
  }

  const chosen = () => dest.flatMap((page: any) =>
    page.sections.map((row: any) => ({ page, row, state: seatState(page, row) })))
    .filter((entry: any) => entry.state.on);

  const allSeats = () => dest.flatMap((p: any) => p.sections.map((r: any) => ({ page: p, row: r })));

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));

  const images: string[] = Array.isArray(f.images) ? f.images : [];
  const variants: any[] = Array.isArray(f.variants) ? f.variants : [];

  // the product's own slug/brand/category arrive as objects on some routes
  const brandId = useMemo(() => {
    const b = f.brand;
    return typeof b === "object" && b ? (b.id || b.slug || "") : (b || "");
  }, [f.brand]);
  const catId = useMemo(() => {
    const c = f.category;
    return typeof c === "object" && c ? (c.id || c.slug || "") : (c || "");
  }, [f.category]);

  const chosenCols: string[] = useMemo(() => {
    const raw = Array.isArray(f.collections) ? f.collections : [];
    return raw.map((c: any) => (typeof c === "object" && c ? (c.id || c.slug || "") : c)).filter(Boolean);
  }, [f.collections]);

  function payload() {
    const out: any = {
      title: f.title.trim(),
      slug: (f.slug || slugify(f.title)).trim(),
      sku: f.sku.trim(),
      status: f.status,
      featured: !!f.featured,
      description: f.description,
      bullets: String(f.bullets || "").split("\n").map((x) => x.trim()).filter(Boolean),
      tags: String(f.tags || "").split(",").map((x) => x.trim()).filter(Boolean),
      images,
      variants,
      collections: chosenCols,
      category: catId || null,
      brand: brandId || null,
      price: f.price === "" ? null : Number(f.price),
      compareAt: f.compareAt === "" ? null : Number(f.compareAt),
      stock: f.stock === "" ? null : Number(f.stock),
      lowStockAt: f.lowStockAt === "" ? null : Number(f.lowStockAt),
      package_weight: f.package_weight === "" ? null : Number(f.package_weight),
      package_dimensions: f.package_dimensions,
      shipping_origin: f.shipping_origin,
      shipping_amount: f.shipping_amount === "" ? null : Number(f.shipping_amount),
      estimated_delivery_days: f.estimated_delivery_days === "" ? null : Number(f.estimated_delivery_days),
      seoTitle: f.seoTitle,
      seoDescription: f.seoDescription,
    };
    if (editing) out.id = product.id;
    return out;
  }

  async function save() {
    setErr("");
    if (!f.title.trim()) { setErr("A product needs a name."); return; }
    // the server stores a missing price as 0, which would put a free item on the shop
    if (f.price === "" || isNaN(Number(f.price))) { setErr("Give it a price. Saving without one would list it at zero."); return; }
    if (Number(f.price) < 0) { setErr("A price cannot be negative."); return; }
    setBusy(true);
    try {
      const savedProduct = await A.api("/admin/catalog/product", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload()),
      });
      /* The sections this product sits in, saved with it. A section that is no
         longer ticked is a section it has been taken out of. */
      const productId = (savedProduct as any)?.product?.id || (savedProduct as any)?.id || (product as any)?.id;
      if (productId && dest.length) {
        await A.api("/admin/cms/product-destinations", {
          method: "PUT",
          body: JSON.stringify({
            productId,
            items: seats()
              .filter((seat: any) => seat.documentId && seat.sectionId)
              .map((seat: any, index: number) => ({
                documentId: seat.documentId,
                sectionId: seat.sectionId,
                price: Number(seat.price) || 0,
                compareAt: Number(seat.compareAt) || 0,
                label: seat.label || "",
                position: index + 1,
              })),
          }),
        });
      }
      onSaved();
    } catch (e: any) {
      setErr(e.message || "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>{editing ? "Edit product" : "New product"}</h1>
          <p>{editing ? "Change anything here and save. The shop updates at once." : "Fill in what you know. You can save as a draft and finish later."}</p>
        </div>
      </div>

      {err && <div className="card"><div className="cb" style={{ whiteSpace: "normal", color: "#b3261e" }}>{err}</div></div>}

      <Group title="The basics" blurb="What it is called, and where it sits in the shop.">
        <Field label="Product name" hint="The name a customer reads.">
          <input className="input" value={f.title} onChange={(e) => { const v = e.target.value; set("title", v); if (!editing && !f.slug) set("slug", slugify(v)); }} placeholder="Studio monitor headphones" />
        </Field>
        <Field label="Web address" hint="Used in the link. Letters, numbers and dashes.">
          <input className="input" value={f.slug} onChange={(e) => set("slug", e.target.value)} placeholder="studio-monitor-headphones" />
        </Field>
        <Field label="Product code (SKU)" hint="Your own reference. Optional.">
          <input className="input" value={f.sku} onChange={(e) => set("sku", e.target.value)} placeholder="FX-A1001" />
        </Field>
        <Field label="Status" hint="Draft is invisible to customers. Approved is on the shop. Archived is retired.">
          <select className="input" value={f.status} onChange={(e) => set("status", e.target.value)}>
            <option value="draft">Draft — hidden</option>
            <option value="approved">Approved — live</option>
            <option value="archived">Archived — retired</option>
          </select>
        </Field>
        <Field label="Department">
          <select className="input" value={catId} onChange={(e) => set("category", e.target.value)}>
            <option value="">No department</option>
            {cats.map((c: any) => <option key={c.id} value={c.id}>{c.title || c.name}</option>)}
          </select>
        </Field>
        <Field label="Brand">
          <select className="input" value={brandId} onChange={(e) => set("brand", e.target.value)}>
            <option value="">No brand</option>
            {brands.map((b: any) => <option key={b.id} value={b.id}>{b.title || b.name}</option>)}
          </select>
        </Field>
        <Field label="Featured on the home page">
          <div className="seg">
            <button className={"btn" + (f.featured ? " dark" : "")} onClick={() => set("featured", !f.featured)} type="button">
              {f.featured ? "Featured" : "Not featured"}
            </button>
          </div>
        </Field>
      </Group>

      {editing && dest.length ? (
        <Group title="Where it appears" blurb="Pick a place from the list. Each place can carry its own price.">
          {/* The places this product is in, as a short list you can open one by one. */}
          {chosen().length ? (
            <div style={{ display: "grid", gap: 8 }}>
              {chosen().map(({ page, row, state }: any) => {
                const key = page.documentId + ":" + row.sectionId;
                const open = openPlace === key;
                const saving = Number(state.row.price) && Number(state.row.compareAt)
                  ? Math.round((1 - Number(state.row.price) / Number(state.row.compareAt)) * 100)
                  : 0;
                return (
                  <div key={key} style={{ border: "1px solid var(--line, #E4E0D8)", borderRadius: 12, background: "#fff", overflow: "hidden" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px" }}>
                      <button type="button" onClick={() => setOpenPlace(open ? "" : key)}
                        style={{ flex: 1, textAlign: "left", background: "none", border: 0, padding: 0, cursor: "pointer" }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink, #12263A)" }}>{row.title}</div>
                        <div style={{ fontSize: 11.5, color: "var(--muted, #6B7684)", marginTop: 2 }}>{page.page}</div>
                      </button>
                      {Number(state.row.price) ? (
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5, fontWeight: 700 }}>
                          {state.row.price}
                          {saving ? <span style={{ color: "var(--ok, #1F7A54)", marginLeft: 6 }}>−{saving}%</span> : null}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11.5, color: "var(--muted, #6B7684)" }}>normal price</span>
                      )}
                      <span onClick={() => setOpenPlace(open ? "" : key)}
                        style={{ fontSize: 16, color: "var(--muted, #6B7684)", cursor: "pointer", transform: open ? "rotate(180deg)" : "none" }}>⌄</span>
                      <button type="button" onClick={() => toggleSeat(page, row, false)}
                        style={{ border: 0, background: "none", cursor: "pointer", fontSize: 17, color: "var(--muted, #6B7684)" }}>×</button>
                    </div>
                    {open ? (
                      <div style={{ borderTop: "1px solid var(--line, #E4E0D8)", padding: "11px 12px", display: "grid", gap: 8, background: "#FBFAF7" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <label style={{ display: "grid", gap: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".03em", textTransform: "uppercase", color: "var(--muted, #6B7684)" }}>Sale price</span>
                            <input className="input" type="number" inputMode="decimal" value={state.row.price || ""} placeholder="0.00"
                              onChange={(event) => setSeat(page, row, { price: event.target.value })} />
                          </label>
                          <label style={{ display: "grid", gap: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".03em", textTransform: "uppercase", color: "var(--muted, #6B7684)" }}>Normal price</span>
                            <input className="input" type="number" inputMode="decimal" value={state.row.compareAt || ""} placeholder="0.00"
                              onChange={(event) => setSeat(page, row, { compareAt: event.target.value })} />
                          </label>
                        </div>
                        <label style={{ display: "grid", gap: 4 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".03em", textTransform: "uppercase", color: "var(--muted, #6B7684)" }}>Short note</span>
                          <input className="input" value={state.row.label || ""} placeholder="e.g. Today only"
                            onChange={(event) => setSeat(page, row, { label: event.target.value })} />
                        </label>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "var(--muted, #6B7684)", padding: "6px 0 10px" }}>
              This product is not in any section yet.
            </div>
          )}

          {/* One drop-down for every place it could go. */}
          <button type="button" className="btn mut" onClick={() => setPlaceMenu(!placeMenu)}
            style={{ width: "100%", marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 12px", borderRadius: 10 }}>
            <span>+ Add a place</span>
            <span style={{ transform: placeMenu ? "rotate(180deg)" : "none" }}>⌄</span>
          </button>

          {placeMenu ? (
            <div style={{ marginTop: 8, border: "1px solid var(--line, #E4E0D8)", borderRadius: 12, background: "#fff", overflow: "hidden" }}>
              <button type="button"
                onClick={() => { set("__seats", allSeats().map(({ page, row }: any) => ({
                  documentId: page.documentId, sectionId: row.sectionId, page: page.page, title: row.title,
                  price: row.price || 0, compareAt: row.compareAt || 0, label: row.label || "" }))); setPlaceMenu(false); }}
                style={{ width: "100%", textAlign: "left", border: 0, background: "#FBFAF7", padding: "12px",
                  cursor: "pointer", font: "inherit", fontSize: 13.5, fontWeight: 700, color: "var(--accent, #E4572E)" }}>
                Add to every place
              </button>
              {dest.map((page: any, pageIndex: number) => (
                <div key={page.documentId} style={{ borderTop: pageIndex ? "1px solid var(--line, #E4E0D8)" : 0 }}>
                  <div style={{ padding: "9px 12px 5px", fontSize: 11, fontWeight: 800, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted, #6B7684)" }}>
                    {page.page}
                  </div>
                  {page.sections.map((row: any) => {
                    const state = seatState(page, row);
                    return (
                      <button key={row.sectionId} type="button" disabled={state.on}
                        onClick={() => { toggleSeat(page, row, true); setPlaceMenu(false); setOpenPlace(page.documentId + ":" + row.sectionId); }}
                        style={{ width: "100%", textAlign: "left", border: 0, borderTop: "1px solid #F1EDE6", background: "none",
                          padding: "11px 12px", cursor: state.on ? "default" : "pointer", opacity: state.on ? .45 : 1,
                          display: "flex", justifyContent: "space-between", alignItems: "center", font: "inherit" }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{row.title}</span>
                        <span style={{ fontSize: 11.5, color: "var(--muted, #6B7684)" }}>{state.on ? "already there" : styleName(row.presentation)}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}
        </Group>
      ) : null}

      <Group
        title="Where it is sold"
        blurb="Channels decide which storefront lists this product. Cost is what you paid for it — never shown to a shopper."
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <input type="checkbox" checked={!!(f.channels?.marketplace ?? true)}
              onChange={(e) => set("channels", { ...(f.channels || {}), marketplace: e.target.checked })} />
            <span>Marketplace</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <input type="checkbox" checked={!!(f.channels?.store ?? true)}
              onChange={(e) => set("channels", { ...(f.channels || {}), store: e.target.checked })} />
            <span>Seller store</span>
          </label>
          <Field label="Cost price">
            <input className="input" type="number" value={f.cost ?? ""} placeholder="what you paid"
              onChange={(e) => set("cost", e.target.value)} />
          </Field>
        </div>
      </Group>

      <Group title="Price and stock" blurb="What it costs, and how many you hold. Compare-at shows a struck-through old price.">
        <Field label="Price (USD)"><input className="input" inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="379.00" /></Field>
        <Field label="Compare-at price" hint="Leave empty if it was never sold at a higher price."><input className="input" inputMode="decimal" value={f.compareAt} onChange={(e) => set("compareAt", e.target.value)} placeholder="429.00" /></Field>
        <Field label="In stock"><input className="input" inputMode="numeric" value={f.stock} onChange={(e) => set("stock", e.target.value)} placeholder="12" /></Field>
        <Field label="Tell me when stock falls to" hint="The console warns you below this number."><input className="input" inputMode="numeric" value={f.lowStockAt} onChange={(e) => set("lowStockAt", e.target.value)} placeholder="3" /></Field>
      </Group>

      <Group title="Pictures" blurb="Pick from the Library or paste a link. The first picture is the one customers see in lists.">
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <button className="btn dark" type="button" onClick={() => setPicking((v) => !v)}>Choose from Library</button>
          <button className="btn" type="button" onClick={() => set("images", [...images, ""])}>Paste a link</button>
        </div>
        {images.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(84px,1fr))", gap: 8, marginBottom: 10 }}>
            {images.map((src, i) => (
              <div key={i} style={{ position: "relative", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden" }}>
                {src ? <img src={A.photo(src)} alt="" style={{ width: "100%", height: 84, objectFit: "cover", display: "block" }} />
                     : <div style={{ height: 84, display: "grid", placeItems: "center", fontSize: 11, color: "var(--muted)" }}>no link</div>}
                <button type="button" className="btn" style={{ width: "100%", borderRadius: 0, fontSize: 11 }}
                  onClick={() => set("images", images.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
          </div>
        )}
        {images.map((src, i) => (
          src === "" ? <input key={"u" + i} className="input" style={{ marginBottom: 8 }} placeholder="https://…" onChange={(e) => { const next = [...images]; next[i] = e.target.value; set("images", next); }} /> : null
        ))}
        {picking && (
          <div className="card" style={{ marginTop: 10 }}>
            <div className="ch"><b>Library — {assets.length} items</b></div>
            <div className="cb" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(70px,1fr))", gap: 6 }}>
              {assets.length === 0 && <p style={{ fontSize: 12, color: "var(--muted)" }}>Nothing in the Library yet. Upload from the Library screen first.</p>}
              {assets.map((a: any) => {
                const url = a.url || a.src;
                const on = images.includes(url);
                return (
                  <button key={a.id || url} type="button" onClick={() => set("images", on ? images.filter((x) => x !== url) : [...images, url])}
                    style={{ padding: 0, border: on ? "2px solid var(--ink)" : "1px solid var(--line)", borderRadius: 8, overflow: "hidden", background: "none" }}>
                    <img src={A.photo(url)} alt="" style={{ width: "100%", height: 62, objectFit: "cover", display: "block" }} />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Group>

      <Group title="What it is" blurb="The words on the product page.">
        <Field label="Description"><textarea className="input" rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="What the product is, in one or two sentences." /></Field>
        <Field label="Bullet points" hint="One per line. These show as a list on the product page."><textarea className="input" rows={4} value={f.bullets} onChange={(e) => set("bullets", e.target.value)} placeholder={"40-hour battery\nActive noise cancelling"} /></Field>
        <Field label="Tags" hint="Comma separated. Used by search."><input className="input" value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="audio, wireless" /></Field>
      </Group>

      <Group title="Variants" blurb="Sizes, colours or capacity. Leave empty if the product comes in one form only.">
        {variants.map((v, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input className="input" placeholder="Size — e.g. Large" value={v.name || v.title || ""}
              onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], name: e.target.value }; set("variants", n); }} />
            <input className="input" placeholder="SKU" value={v.sku || ""}
              onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], sku: e.target.value }; set("variants", n); }} />
            <input className="input" inputMode="decimal" placeholder="Price" value={v.price ?? ""}
              onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], price: e.target.value }; set("variants", n); }} />
            <div style={{ display: "flex", gap: 6 }}>
              <input className="input" inputMode="numeric" placeholder="Stock" value={v.stock ?? ""}
                onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], stock: e.target.value }; set("variants", n); }} />
              <button className="btn" type="button" onClick={() => set("variants", variants.filter((_, j) => j !== i))}>Remove</button>
            </div>
          </div>
        ))}
        <button className="btn" type="button" onClick={() => set("variants", [...variants, { name: "", sku: "", price: "", stock: "" }])}>+ Add a variant</button>
      </Group>

      <Group title="Shipping" blurb="Needed for a delivery estimate. Changing these changes what the customer is quoted.">
        <Field label="Parcel weight (kg)"><input className="input" inputMode="decimal" value={f.package_weight} onChange={(e) => set("package_weight", e.target.value)} placeholder="1.2" /></Field>
        <Field label="Parcel size" hint="Length × width × height."><input className="input" value={f.package_dimensions} onChange={(e) => set("package_dimensions", e.target.value)} placeholder="30 × 20 × 10 cm" /></Field>
        <Field label="Ships from"><input className="input" value={f.shipping_origin} onChange={(e) => set("shipping_origin", e.target.value)} placeholder="Lagos, NG" /></Field>
        <Field label="Delivery charge (USD)" hint="Leave empty to use the shop-wide rule."><input className="input" inputMode="decimal" value={f.shipping_amount} onChange={(e) => set("shipping_amount", e.target.value)} placeholder="12.00" /></Field>
        <Field label="Delivery takes (days)"><input className="input" inputMode="numeric" value={f.estimated_delivery_days} onChange={(e) => set("estimated_delivery_days", e.target.value)} placeholder="5" /></Field>
      </Group>

      <Group title="Search listing" blurb="What Google and the shop's own search show. Optional — the name and description are used if left empty.">
        <Field label="Search title"><input className="input" value={f.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} placeholder="Wireless headphones — Ferixas" /></Field>
        <Field label="Search description"><textarea className="input" rows={3} value={f.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} placeholder="One sentence for search results." /></Field>
      </Group>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="cb" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn dark" disabled={busy} onClick={save} type="button">
            {busy ? "Saving…" : editing ? "Save changes" : "Create product"}
          </button>
          <button className="btn" disabled={busy} onClick={onClose} type="button">Cancel</button>
        </div>
      </div>
    </>
  );
}
