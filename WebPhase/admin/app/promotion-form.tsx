"use client";

/* Promotion create and edit.
 *
 * A promotion is a name, a window of time, and a sale price per product. The shop
 * computes the live state from the dates: before the window it is scheduled,
 * inside it the sale price replaces the product price, after it the price goes
 * back. `draft` is the only status that outranks the dates, so "published" here
 * means the model's own word, `scheduled` — the dates then decide.
 *
 * Two things this form has to do that the server does not:
 *
 * 1. Time zones. The server parses a timestamp without an offset as UTC. A
 *    datetime-local box gives wall-clock time with no offset, so submitting it
 *    raw would shift the whole window by the owner's distance from UTC. Values
 *    are converted through the browser's own zone in both directions.
 *
 * 2. Sanity. Nothing on the server checks that the end is after the start, or
 *    that a sale price is actually lower than the price it replaces. A promotion
 *    with both faults would save happily and either never run or raise prices.
 */

import { useEffect, useMemo, useState } from "react";
import * as A from "./api";
import { Field, Check, Picture, Foot, Pills } from "./form-kit";

/** ISO from the server → a value a datetime-local box accepts, in local time. */
function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value (local wall time) → ISO in UTC, which is what is stored. */
function toISO(local?: string) {
  if (!local) return undefined;
  const d = new Date(local);          // interpreted in this browser's zone
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function money(n: number) {
  return `$${Number(n || 0).toFixed(2)}`;
}

type ItemDraft = { on: boolean; salePrice: string; quantityLimit: string };

export function PromotionForm({ sale, onClose, onSaved }:
  { sale?: any | null; onClose: () => void; onSaved: () => void }) {

  const editing = !!sale?.id;
  const [name, setName] = useState(sale?.name || "");
  const [headline, setHeadline] = useState(sale?.headline || "");
  const [banner, setBanner] = useState(sale?.bannerUrl || "");
  const [startsAt, setStartsAt] = useState(toLocalInput(sale?.startsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(sale?.endsAt));
  const [published, setPublished] = useState((sale?.status || "draft") !== "draft");

  const [products, setProducts] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [items, setItems] = useState<Record<string, ItemDraft>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [prod, media] = await Promise.all([
          A.api("/admin/catalog/products?limit=300").catch(() => ({ products: [] })),
          A.api("/admin/media").catch(() => ({ assets: [] })),
        ]);
        const list = prod.products || prod.items || [];
        setProducts(list);
        setAssets(media.assets || []);
        /* an existing promotion's items become the starting ticks */
        const draft: Record<string, ItemDraft> = {};
        for (const it of sale?.items || []) {
          draft[it.productId] = {
            on: true,
            salePrice: String(it.salePrice ?? ""),
            quantityLimit: it.quantityLimit ? String(it.quantityLimit) : "",
          };
        }
        setItems(draft);
      } finally {
        setLoading(false);
      }
    })();
  }, [sale?.id]);

  const chosen = useMemo(
    () => products.filter((p) => items[p.id]?.on),
    [products, items]
  );

  function toggleProduct(p: any, on: boolean) {
    setItems((prev) => ({
      ...prev,
      [p.id]: {
        on,
        salePrice: prev[p.id]?.salePrice || (on ? (Number(p.price) * 0.9).toFixed(2) : ""),
        quantityLimit: prev[p.id]?.quantityLimit || "",
      },
    }));
  }

  function setItem(p: string, patch: Partial<ItemDraft>) {
    setItems((prev) => ({ ...prev, [p]: { ...(prev[p] || { on: true, salePrice: "", quantityLimit: "" }), ...patch } }));
  }

  async function submit() {
    setErr("");
    if (!name.trim()) { setErr("Give the promotion a name."); return; }
    const startsIso = toISO(startsAt);
    const endsIso = toISO(endsAt);
    if (!startsIso || !endsIso) { setErr("Set when it starts and when it ends."); return; }
    if (new Date(endsIso) <= new Date(startsIso)) {
      setErr("The end has to be after the start."); return;
    }
    if (!chosen.length) { setErr("Pick at least one product, or there is nothing on sale."); return; }

    for (const p of chosen) {
      const sp = Number(items[p.id]?.salePrice);
      if (!Number.isFinite(sp) || sp <= 0) {
        setErr(`Set a sale price for ${p.title}.`); return;
      }
      if (sp >= Number(p.price)) {
        setErr(`${p.title} would cost more on sale than it does now. Lower the sale price or take it off.`);
        return;
      }
    }

    setBusy(true);
    try {
      await A.api("/admin/promotions", {
        method: "POST",
        body: JSON.stringify({
          id: sale?.id || undefined,
          name: name.trim(),
          headline: headline || "",
          bannerUrl: banner || "",
          startsAt: startsIso,
          endsAt: endsIso,
          status: published ? "scheduled" : "draft",
          items: chosen.map((p) => ({
            productId: p.id,
            salePrice: Number(items[p.id]?.salePrice) || 0,
            quantityLimit: Number(items[p.id]?.quantityLimit) || 0,
          })),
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
          <h3>{editing ? "Edit promotion" : "New promotion"}</h3>
          <p className="sub">
            A sale price for a set of products, between two dates. Outside those dates the
            normal price comes back on its own.
          </p>

          <Field label="Name" hint="What you call it internally, and the title the shop shows.">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Winter home sale" autoFocus />
          </Field>

          <Field label="Headline" hint="Optional line shown with the sale on the shop.">
            <input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Up to 30% off until Sunday" />
          </Field>

          <Picture value={banner} assets={assets} onChange={setBanner}
            label="Banner" hint="Optional. A wide picture for any section that promotes this sale." />

          <Field label="Starts" hint="Your local time.">
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label="Ends" hint="Your local time. Prices go back to normal automatically after this.">
            <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </Field>

          <Field label="State" hint="A draft never reaches the shop. Scheduled runs by its dates.">
            <Pills value={published ? "scheduled" : "draft"} onChange={(v) => setPublished(v === "scheduled")}
              options={[{ id: "draft", label: "Draft" }, { id: "scheduled", label: "Scheduled" }]} />
          </Field>

          <Field label="Products on sale" hint="Tick the products, then set the price each one sells at during the sale.">
            {loading ? <span style={{ fontSize: 12 }}>Loading products…</span> : (
              <div style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--line, #ddd)", borderRadius: 8 }}>
                {products.length === 0 ? (
                  <p style={{ fontSize: 12.5, padding: 12, margin: 0 }}>No products in the catalogue yet.</p>
                ) : products.map((p: any) => {
                  const row = items[p.id];
                  const on = !!row?.on;
                  const sp = Number(row?.salePrice || 0);
                  const pct = sp > 0 && Number(p.price) > 0 ? Math.round((1 - sp / Number(p.price)) * 100) : 0;
                  return (
                    <div key={p.id} style={{ padding: "9px 11px", borderTop: "1px solid var(--line-soft, #eee)" }}>
                      <label style={{ display: "flex", gap: 9, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={on} onChange={(e) => toggleProduct(p, e.target.checked)} />
                        <span style={{ flex: 1, fontSize: 12.5 }}>
                          <b style={{ display: "block" }}>{p.title}</b>
                          <span style={{ color: "var(--muted)", fontSize: 11.5 }}>now {money(p.price)}</span>
                        </span>
                        {on && sp > 0 ? (
                          <span className="badge ok" style={{ fontSize: 11 }}>−{pct}%</span>
                        ) : null}
                      </label>
                      {on ? (
                        <div style={{ display: "flex", gap: 8, marginTop: 7, paddingLeft: 25 }}>
                          <input type="number" min="0" step="0.01" value={row?.salePrice ?? ""}
                            onChange={(e) => setItem(p.id, { salePrice: e.target.value })}
                            placeholder="sale price" style={{ flex: 1 }} />
                          <input type="number" min="0" step="1" value={row?.quantityLimit ?? ""}
                            onChange={(e) => setItem(p.id, { quantityLimit: e.target.value })}
                            placeholder="limit (optional)" style={{ flex: 1 }} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
            <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>
              {chosen.length} product{chosen.length === 1 ? "" : "s"} on sale. The second box caps how many sell at the sale
              price — leave it empty for no cap.
            </span>
          </Field>

          {err ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{err}</p> : null}
          <Foot busy={busy} editing={editing} onClose={onClose} onSubmit={submit} label="Create promotion" />
        </div>
      </div>
    </>
  );
}
