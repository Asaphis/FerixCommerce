"use client";

/* Banner create and edit.
 *
 * A banner is reusable media plus words: an image or a video, an optional
 * headline block, up to two buttons, an accent colour, and an order. Hero
 * sections on the shop either hold their own slides or point at one of these by
 * id, so a banner written here can be reused in several places.
 *
 * The fields are exactly the ones the server accepts and the shop reads.
 * `audience` is deliberately absent: the server stores it, but nothing in the
 * storefront or the public feed ever looks at it, so offering it would be a
 * control that does nothing.
 */

import { useEffect, useState } from "react";
import * as A from "./api";
import { Field, Check, Picture, Foot, Pills } from "./form-kit";

const blank: any = {
  kind: "image",
  eyebrow: "",
  headline: "",
  body: "",
  mediaUrl: "",
  ctaLabel: "Shop now",
  ctaHref: "/browse",
  secondaryLabel: "",
  secondaryHref: "",
  accent: "#EA6A16",
  showText: true,
  active: true,
  position: 0,
};

export function BannerForm({ banner, onClose, onSaved }:
  { banner?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!banner?.id;
  const [f, setF] = useState<any>(() => ({ ...blank, ...(banner || {}) }));
  const [assets, setAssets] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    A.api("/admin/media").then((d: any) => setAssets(d.assets || [])).catch(() => {});
  }, []);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));

  async function submit() {
    setErr("");
    if (!String(f.mediaUrl || "").trim()) {
      setErr(f.kind === "video" ? "Upload a video or paste its path first." : "Upload a picture or paste its path first.");
      return;
    }
    if (!String(f.headline || "").trim() && !String(f.body || "").trim() && f.showText) {
      setErr("Add a headline or a line of body text, or switch the words off.");
      return;
    }
    setBusy(true);
    try {
      await A.api("/admin/cms/banner", {
        method: "POST",
        body: JSON.stringify({
          id: banner?.id || undefined,
          kind: f.kind,
          eyebrow: f.eyebrow || "",
          headline: f.headline || "",
          body: f.body || "",
          mediaUrl: f.mediaUrl,
          ctaLabel: f.ctaLabel || "Shop now",
          ctaHref: f.ctaHref || "/browse",
          secondaryLabel: f.secondaryLabel || "",
          secondaryHref: f.secondaryHref || "",
          accent: f.accent || "#EA6A16",
          showText: !!f.showText,
          active: !!f.active,
          order: Number(f.position) || 0,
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
          <h3>{editing ? "Edit banner" : "New banner"}</h3>
          <p className="sub">
            A wide picture or video with words over it. Use it in a hero section, or reuse it by
            name wherever a section asks for a banner.
          </p>

          <Field label="What kind" hint="A still picture, or a looping video with no sound.">
            <Pills value={f.kind} onChange={(v) => set("kind", v)}
              options={[{ id: "image", label: "Picture" }, { id: "video", label: "Video" }]} />
          </Field>

          <Picture value={f.mediaUrl || ""} assets={assets} onChange={(v) => set("mediaUrl", v)}
            label={f.kind === "video" ? "Video file" : "Picture"}
            accept={f.kind === "video" ? "video" : "image"}
            hint={f.kind === "video"
              ? "MP4 or WebM. Upload one, or paste the path of a file already here."
              : "Wide images work best — around 1600 × 700. Upload one, or pick from the library."} />

          <Field label="Small label" hint="Optional. A short word above the headline, like “New season”.">
            <input value={f.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} placeholder="New season" />
          </Field>

          <Field label="Headline" hint="The big line. Keep it to a handful of words.">
            <input value={f.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Up to 40% off home" />
          </Field>

          <Field label="Supporting line" hint="Optional. One sentence under the headline.">
            <textarea value={f.body} onChange={(e) => set("body", e.target.value)} rows={2}
              placeholder="Ends Sunday, while stock lasts." />
          </Field>

          <Field label="Main button" hint="The words on the button and where it goes. Where it goes must start with / for a page on this shop.">
            <div style={{ display: "flex", gap: 8 }}>
              <input value={f.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} placeholder="Shop now" style={{ flex: 1 }} />
              <input value={f.ctaHref} onChange={(e) => set("ctaHref", e.target.value)} placeholder="/browse" style={{ flex: 1 }} />
            </div>
          </Field>

          <Field label="Second button" hint="Optional. Leave both boxes empty for a single button.">
            <div style={{ display: "flex", gap: 8 }}>
              <input value={f.secondaryLabel} onChange={(e) => set("secondaryLabel", e.target.value)} placeholder="See the range" style={{ flex: 1 }} />
              <input value={f.secondaryHref} onChange={(e) => set("secondaryHref", e.target.value)} placeholder="/browse" style={{ flex: 1 }} />
            </div>
          </Field>

          <Field label="Accent colour" hint="Used for the button and small details on this banner.">
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="color" value={f.accent || "#EA6A16"} onChange={(e) => set("accent", e.target.value)}
                style={{ width: 44, height: 32, padding: 0, border: "none", background: "none" }} />
              <input value={f.accent} onChange={(e) => set("accent", e.target.value)} placeholder="#EA6A16" style={{ flex: 1 }} />
            </div>
          </Field>

          <Field label="Order" hint="Lower numbers run first where banners are listed.">
            <input type="number" value={f.position} onChange={(e) => set("position", e.target.value)} placeholder="0" />
          </Field>

          <Check label="Show the words" hint="Off shows the picture or video on its own, with no text over it."
            checked={!!f.showText} onChange={(v) => set("showText", v)} />
          <Check label="Live on the shop" hint="Off keeps it saved but off the storefront."
            checked={!!f.active} onChange={(v) => set("active", v)} />

          {err ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{err}</p> : null}
          <Foot busy={busy} editing={editing} onClose={onClose} onSubmit={submit} label="Create banner" />
        </div>
      </div>
    </>
  );
}
