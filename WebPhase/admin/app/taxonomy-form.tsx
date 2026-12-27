"use client";

import { useEffect, useState } from "react";
import * as A from "./api";
import { slugify, Field, Check, Picture, Foot } from "./form-kit";

/* Create and edit forms for the two things products depend on: departments and
   brands. Both used to be a single window.prompt asking for a name, which meant
   everything else the server accepts — the picture, the blurb, whether it shows
   in the nav, whether it is a tile — could only be set by editing the database.

   One component each, used for both new and existing rows, so there is no second
   code path to drift. */

/* ── department ───────────────────────────────────────────────── */

const blankDept: any = {
  name: "", slug: "", blurb: "", image: "", position: 0,
  showInNav: true, showAsTile: true, showAsText: false, visible: true,
};

export function DepartmentForm({ department, onClose, onSaved }:
  { department?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!department?.slug;
  const [f, setF] = useState<any>(() => ({ ...blankDept, ...(department || {}) }));
  const [assets, setAssets] = useState<any[]>([]);
  const [slugTouched, setSlugTouched] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    A.api("/admin/media").then((d: any) => setAssets(d.assets || [])).catch(() => {});
  }, []);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  const setName = (v: string) => {
    setF((p: any) => ({ ...p, name: v, slug: slugTouched ? p.slug : slugify(v) }));
  };

  async function submit() {
    setErr("");
    if (!String(f.name || "").trim()) { setErr("Give the department a name."); return; }
    const slug = String(f.slug || slugify(f.name)).trim();
    if (!slug) { setErr("That name does not make a usable web address. Add one by hand."); return; }
    setBusy(true);
    try {
      await A.api("/admin/catalog/category", {
        method: "POST",
        body: JSON.stringify({
          name: String(f.name).trim(), slug,
          blurb: f.blurb || "", image: f.image || "",
          showInNav: !!f.showInNav, showAsTile: !!f.showAsTile, showAsText: !!f.showAsText,
          visible: !!f.visible, position: Number(f.position) || 0,
        }),
      });
      onSaved();
    } catch (e: any) {
      setErr(e.message || "Could not save.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet-wrap">
        <div className="sheet">
          <h3>{editing ? "Edit department" : "New department"}</h3>
          <p className="sub">A department groups products. The shop reads this list for its tiles and its menu.</p>

          <Field label="Name" hint="What customers see, for example “Home &amp; Kitchen”.">
            <input value={f.name} onChange={(e) => setName(e.target.value)} placeholder="Home & Kitchen" autoFocus />
          </Field>

          <Field label="Web address" hint={`Departments live at /departments/${f.slug || slugify(f.name) || "…"}`}>
            <input value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", slugify(e.target.value)); }}
              placeholder="home-kitchen" />
          </Field>

          <Field label="One-line description" hint="Optional. Appears under the name on some layouts.">
            <input value={f.blurb} onChange={(e) => set("blurb", e.target.value)} placeholder="Cookware, storage, small appliances" />
          </Field>

          <Picture value={f.image || ""} assets={assets} onChange={(v) => set("image", v)} />

          <Field label="Order" hint="Lower numbers come first. Use 10, 20, 30 so you can slot one in later.">
            <input type="number" value={f.position} onChange={(e) => set("position", e.target.value)} placeholder="0" />
          </Field>

          <Check label="Show in the menu" hint="Adds this department to the storefront navigation."
            checked={!!f.showInNav} onChange={(v) => set("showInNav", v)} />
          <Check label="Show as a tile" hint="The picture tiles on the shop's department grid."
            checked={!!f.showAsTile} onChange={(v) => set("showAsTile", v)} />
          <Check label="Show as a text link" hint="A plain link, for departments that do not have a picture yet."
            checked={!!f.showAsText} onChange={(v) => set("showAsText", v)} />
          <Check label="Visible" hint="Off hides it everywhere without deleting it."
            checked={!!f.visible} onChange={(v) => set("visible", v)} />

          {err ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{err}</p> : null}
          <Foot busy={busy} editing={editing} onClose={onClose} onSubmit={submit} label="Create department" />
        </div>
      </div>
    </>
  );
}

/* ── brand ────────────────────────────────────────────────────── */

const blankBrand: any = { name: "", slug: "", description: "", imageUrl: "", position: 0, featured: false, visible: true };

export function BrandForm({ brand, onClose, onSaved }:
  { brand?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!brand?.id;
  const [f, setF] = useState<any>(() => ({
    ...blankBrand,
    ...(brand || {}),
    /* seeded rows carry `logo`; the form edits one picture either way */
    imageUrl: brand?.imageUrl || brand?.logo || "",
  }));
  const [assets, setAssets] = useState<any[]>([]);
  const [slugTouched, setSlugTouched] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    A.api("/admin/media").then((d: any) => setAssets(d.assets || [])).catch(() => {});
  }, []);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  const setName = (v: string) => {
    setF((p: any) => ({ ...p, name: v, slug: slugTouched ? p.slug : slugify(v) }));
  };

  async function submit() {
    setErr("");
    const name = String(f.name || "").trim();
    const slug = String(f.slug || slugify(name)).trim();
    if (!name) { setErr("Give the brand a name."); return; }
    if (!slug) { setErr("That name does not make a usable web address. Add one by hand."); return; }
    setBusy(true);
    const body = {
      name, slug,
      description: f.description || "",
      imageUrl: f.imageUrl || "",
      featured: !!f.featured,
      visible: !!f.visible,
      position: Number(f.position) || 0,
    };
    try {
      if (editing) {
        await A.api("/admin/cms/brand", { method: "PATCH", body: JSON.stringify({ id: brand.id, ...body }) });
      } else {
        await A.api("/admin/cms/brand", { method: "POST", body: JSON.stringify(body) });
      }
      onSaved();
    } catch (e: any) {
      setErr(e.message || "Could not save.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet-wrap">
        <div className="sheet">
          <h3>{editing ? "Edit brand" : "New brand"}</h3>
          <p className="sub">Brands feed the brand row on the shop and the brand filter on products.</p>

          <Field label="Name" hint="The label customers see.">
            <input value={f.name} onChange={(e) => setName(e.target.value)} placeholder="Adidas" autoFocus />
          </Field>

          <Field label="Web address" hint={`Brands live at /brands/${f.slug || slugify(f.name) || "…"}`}>
            <input value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", slugify(e.target.value)); }}
              placeholder="adidas" />
          </Field>

          <Field label="Description" hint="Optional. Up to 500 characters.">
            <textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={3}
              placeholder="What this brand is known for" />
          </Field>

          <Picture value={f.imageUrl || ""} assets={assets} onChange={(v) => set("imageUrl", v)} />

          <Field label="Order" hint="Lower numbers come first in the brand row.">
            <input type="number" value={f.position} onChange={(e) => set("position", e.target.value)} placeholder="0" />
          </Field>

          <Check label="Featured" hint="Eligible for the highlighted brand slots."
            checked={!!f.featured} onChange={(v) => set("featured", v)} />
          <Check label="Visible" hint="Off removes it from the shop without deleting it."
            checked={!!f.visible} onChange={(v) => set("visible", v)} />

          {err ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{err}</p> : null}
          <Foot busy={busy} editing={editing} onClose={onClose} onSubmit={submit} label="Create brand" />
        </div>
      </div>
    </>
  );
}

/* ── collection ───────────────────────────────────────────────── */

const blankCollection: any = { name: "", slug: "", blurb: "", image: "", position: 0, visible: true };

export function CollectionForm({ collection, onClose, onSaved }:
  { collection?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!collection?.slug;
  const [f, setF] = useState<any>(() => ({ ...blankCollection, ...(collection || {}) }));
  const [assets, setAssets] = useState<any[]>([]);
  const [slugTouched, setSlugTouched] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    A.api("/admin/media").then((d: any) => setAssets(d.assets || [])).catch(() => {});
  }, []);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  const setName = (v: string) => {
    setF((p: any) => ({ ...p, name: v, slug: slugTouched ? p.slug : slugify(v) }));
  };

  async function submit() {
    setErr("");
    const name = String(f.name || "").trim();
    const slug = String(f.slug || slugify(name)).trim();
    if (!name) { setErr("Give the collection a name."); return; }
    if (!slug) { setErr("That name does not make a usable web address. Add one by hand."); return; }
    setBusy(true);
    try {
      await A.api("/admin/catalog/collection", {
        method: "POST",
        body: JSON.stringify({
          name, slug, blurb: f.blurb || "", image: f.image || "",
          visible: !!f.visible, position: Number(f.position) || 0,
        }),
      });
      onSaved();
    } catch (e: any) {
      setErr(e.message || "Could not save.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet-wrap">
        <div className="sheet">
          <h3>{editing ? "Edit collection" : "New collection"}</h3>
          <p className="sub">
            A collection is a shelf by theme rather than by department — “New season”, “Under $100”.
            Put products on it from the product form; a product can sit on several.
          </p>

          <Field label="Name" hint="What customers see on the shelf.">
            <input value={f.name} onChange={(e) => setName(e.target.value)} placeholder="Under $100" autoFocus />
          </Field>

          <Field label="Web address" hint={`Collections live at /collection/${f.slug || slugify(f.name) || "…"}`}>
            <input value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", slugify(e.target.value)); }}
              placeholder="under-100" />
          </Field>

          <Field label="One-line description" hint="Optional. The line under the shelf title.">
            <input value={f.blurb} onChange={(e) => set("blurb", e.target.value)} placeholder="Useful things that cost less than a hundred." />
          </Field>

          <Picture value={f.image || ""} assets={assets} onChange={(v) => set("image", v)} />

          <Field label="Order" hint="Lower numbers come first where collections are listed.">
            <input type="number" value={f.position} onChange={(e) => set("position", e.target.value)} placeholder="0" />
          </Field>

          <Check label="Visible" hint="Off hides the shelf without deleting it or unassigning its products."
            checked={!!f.visible} onChange={(v) => set("visible", v)} />

          {err ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{err}</p> : null}
          <Foot busy={busy} editing={editing} onClose={onClose} onSubmit={submit} label="Create collection" />
        </div>
      </div>
    </>
  );
}
