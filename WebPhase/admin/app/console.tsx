"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as A from "./api";
import Editor from "./editor";
import ProductForm from "./product-form";
import { DepartmentForm, BrandForm } from "./taxonomy-form";
import { People, Team, AuditLog, Errors, Analytics, Payments, Payouts, Refunds,
  Review, Promotions, Collections, Banners, Adverts, ComingSoon } from "./screens";

/* ── little shared bits ───────────────────────────────────────── */

type ToastFn = (message: string, bad?: boolean) => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function Sheet({
  title, sub, onClose, children,
}: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet-wrap">
        <div className="sheet">
          {/* Every sheet was closeable only by tapping the backdrop, and on a phone
              the sheet covers the screen — so a panel could trap you with no way
              out. The close control belongs here, once, for all of them. */}
          <div className="sheet-head">
            <div style={{ minWidth: 0 }}>
              <h3>{title}</h3>
              {sub ? <p className="sub">{sub}</p> : null}
            </div>
            <button type="button" className="sheet-x" onClick={onClose} aria-label="Close this panel">
              <span aria-hidden="true">✕</span>
              <span className="sheet-x-label">Close</span>
            </button>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}

export function useData(path: string | null) {
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState("");
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const next = await A.api(path);
      setData(next);
      setError("");
    } catch (err: any) {
      const raw = String(err?.message || "");
      setError(/failed to fetch|networkerror|load failed/i.test(raw)
        ? "The console could not reach the server. Check your connection, then try again."
        : raw || "Could not load that");
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, reload: load };
}

function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="empty">
      <b>{label}</b>
    </div>
  );
}
function Failed({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty">
      <b>That did not load</b>
      {message}
      {onRetry ? (
        <div style={{ marginTop: 12 }}>
          <button className="btn ghost sm" onClick={onRetry}>Try again</button>
        </div>
      ) : null}
    </div>
  );
}
const pic = (value?: string | null) => A.photo(value);

/* ── sign in ──────────────────────────────────────────────────── */

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await A.login(email.trim(), password);
      A.setToken(result.token);
      onDone();
    } catch (err: any) {
      setError(err?.message || "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signin">
      <form className="signin-card" onSubmit={submit}>
        <div className="logo">
          <div className="logo-mark">F</div>
          <div className="logo-name">Ferixas</div>
        </div>
        <h1>Sign in to the console</h1>
        <p>Everything the shop shows is controlled from here.</p>
        {error ? <div className="err">{error}</div> : null}
        <div style={{ marginBottom: 12 }}>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="username"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button className="btn dark full" type="submit" disabled={busy}>
          {busy ? <span className="spin" /> : null}
          {busy ? "Signing in" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

/* ── home ─────────────────────────────────────────────────────── */

function Home({ go }: { go: (route: string) => void }) {
  const overview = useData("/admin/overview");
  const pages = useData("/admin/cms/pages");
  const t = overview.data?.totals;
  const settings = overview.data?.settings;

  return (
    <>
      <div className="hero">
        <h2>{settings?.platformName || "Your shop"} is <em>connected</em></h2>
        <p>
          Every change you make here is written to the shop immediately — pages, sections,
          pictures, departments, brands, products and prices.
        </p>
        <div className="acts">
          <button className="btn dark" onClick={() => go("pages")}>Edit the shop</button>
          <button className="btn ghost" onClick={() => go("orders")}>See orders</button>
        </div>
      </div>

      <div className="stats">
        <button className="stat" onClick={() => go("orders")}>
          <div className="k">Orders</div>
          <div className="v">{t ? t.orders : "—"}</div>
          <div className="d">{A.money(t?.gmv, settings?.currency)} in total</div>
        </button>
        <button className="stat" onClick={() => go("products")}>
          <div className="k">Products</div>
          <div className="v">{t ? t.products ?? "—" : "—"}</div>
          <div className="d">in the catalogue</div>
        </button>
        <button className="stat" onClick={() => go("pages")}>
          <div className="k">Pages</div>
          <div className="v">{pages.data?.pages ? pages.data.pages.length : "—"}</div>
          <div className="d">on the shop</div>
        </button>
        <button className="stat" onClick={() => go("media")}>
          <div className="k">Pictures</div>
          <div className="v">{overview.data?.media?.total ?? "—"}</div>
          <div className="d">in the library</div>
        </button>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="ch"><h2>Your shop&apos;s pages</h2>
            <button className="btn ghost sm" onClick={() => go("pages")}>All pages</button></div>
          <div className="cb tight">
            {pages.loading ? <Loading /> : pages.error ? <Failed message={pages.error} onRetry={pages.reload} /> :
              (pages.data?.pages || []).slice(0, 6).map((p: any) => (
                <button key={p.id} className="row" onClick={() => go("page/" + p.id)}>
                  <div className="t">
                    <b>{p.title}</b>
                    <span>{p.sectionCount} section{p.sectionCount === 1 ? "" : "s"} · {p.status}</span>
                  </div>
                  <div className="r">Open ›</div>
                </button>
              ))}
          </div>
        </div>

        <div className="card">
          <div className="ch"><h2>What the shop is set to</h2></div>
          <div className="cb">
            <div className="kv"><span className="k">Currency</span><span className="v">{settings?.currency || "—"}</span></div>
            <div className="kv"><span className="k">Tax added at checkout</span><span className="v">{settings?.taxRatePct ?? "—"}%</span></div>
            <div className="kv"><span className="k">Free delivery from</span><span className="v">{A.money(settings?.freeShippingOver, settings?.currency)}</span></div>
            <div className="kv"><span className="k">Support email</span><span className="v">{settings?.supportEmail || "—"}</span></div>
            <button className="btn ghost full" style={{ marginTop: 12 }} onClick={() => go("switches")}>
              Shop settings
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ── pages ────────────────────────────────────────────────────── */

function Pages({ go }: { go: (route: string) => void }) {
  const pages = useData("/admin/cms/pages");
  const toast = useToast();
  const [busy, setBusy] = useState("");

  async function makePage() {
    const title = window.prompt("What is this page called?");
    if (!title) return;
    setBusy("new");
    try {
      const made = await A.api("/admin/cms/page", {
        method: "POST",
        body: JSON.stringify({ title, document_type: "marketplace_home" }),
      });
      toast("Page created");
      pages.reload();
      const id = made?.page?.id || made?.id;
      if (id) go("page/" + id);
    } catch (err: any) {
      toast(err.message, true);
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>The shop&apos;s pages</h1>
          <p>Open a page to change its sections, pictures and words. Saving puts it on the shop.</p>
        </div>
        <button className="btn dark" onClick={makePage} disabled={busy === "new"}>+ New page</button>
      </div>

      <div className="card">
        <div className="cb tight">
          {pages.loading ? <Loading /> : pages.error ? <Failed message={pages.error} onRetry={pages.reload} /> :
            (pages.data?.pages || []).length === 0 ? (
              <div className="empty"><b>No pages yet</b>Create one to begin.</div>
            ) : (pages.data.pages || []).map((p: any) => (
              /* A row, not a button: it now holds a real link to the page as well as
                 the way into the editor, and a link inside a button cannot be
                 clicked on its own. */
              <div key={p.id} className="row" role="button" tabIndex={0}
                onClick={() => go("page/" + p.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") go("page/" + p.id); }}>
                <div className="t">
                  <b>{p.title}</b>
                  {/* The address, in plain text. This used to print the database
                      name, which tells a manager nothing and is not something they
                      could ever look at. */}
                  <span>
                    <code>{p.path || "—"}</code>
                    {" · "}{p.sectionCount} {p.sectionCount === 1 ? "block" : "blocks"}
                    {" · "}{p.visibleCount} showing
                  </span>
                </div>
                <div className="r">
                  <span className={"badge " + (p.status === "published" ? "ok" : "mut")}>{p.status}</span>
                  {p.pathExample ? (
                    <a href={p.pathExample} target="_blank" rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{ fontSize: 11, color: "var(--accent, #b4532a)", textDecoration: "underline" }}>
                      View ↗
                    </a>
                  ) : null}
                  <small>Open ›</small>
                </div>
              </div>
            ))}
        </div>
      </div>
    </>
  );
}

/* ── photos ───────────────────────────────────────────────────── */

function Photos() {
  const media = useData("/admin/media");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const assets: any[] = media.data?.assets || [];

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        await A.uploadPhoto(file);
      }
      toast("Uploaded");
      media.reload();
    } catch (err: any) {
      toast(err.message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Library</h1>
          <p>Banners, product photos, logos, icons and video — {assets.length} in here, all reusable across the shop.</p>
        </div>
        <label className="btn dark" style={{ cursor: "pointer" }}>
          {busy ? "Uploading…" : "+ Upload files"}
          <input type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        </label>
      </div>

      <div className="card">
        <div className="cb">
          {media.loading ? <Loading /> : media.error ? <Failed message={media.error} onRetry={media.reload} /> :
            assets.length === 0 ? (
              <div className="empty"><b>Nothing uploaded yet</b>
                Your demo pictures still live at /media/demo. Anything you upload lands here.</div>
            ) : (
              <div className="tiles">
                {assets.map((m: any) => (
                  <div key={m.id} className="tile">
                    <img src={pic(m.url)} alt={m.alt || ""} />
                    <div className="b">
                      <b style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>
                        {m.label || m.alt || "photo"}
                      </b>
                      <span>{Math.round((m.bytes || 0) / 1024)} KB</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>
      </div>
    </>
  );
}

/* ── departments ──────────────────────────────────────────────── */

function Departments() {
  const cats = useData("/admin/catalog/categories");
  const toast = useToast();
  const [form, setForm] = useState<any>(null);

  async function remove(slug: string, name: string) {
    if (!window.confirm(`Delete ${name}? Products keep existing but lose this department.`)) return;
    try {
      /* the endpoint reads a body, not a query string — ?id= answered 422 */
      await A.api("/admin/catalog/category", {
        method: "DELETE",
        body: JSON.stringify({ slug }),
      });
      toast("Department deleted");
      cats.reload();
    } catch (err: any) {
      toast(err.message, true);
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Departments</h1>
          <p>How the catalogue is grouped. The shop reads these directly.</p>
        </div>
        <button className="btn dark" onClick={() => setForm({})}>+ New department</button>
      </div>
      {cats.loading ? <Loading /> : cats.error ? <Failed message={cats.error} onRetry={cats.reload} /> : (
        <div className="tiles">
          {(cats.data?.categories || []).map((c: any) => (
            <div key={c.id} className="tile">
              <img src={pic(c.image)} alt={c.name} />
              <div className="b"><b>{c.name}</b><span>{c.count ?? 0} products</span></div>
              <div className="ctl">
                <span className={"badge " + (c.status === "active" ? "ok" : "mut")}>{c.status}</span>
                <button className="mini" style={{ marginLeft: "auto" }} onClick={() => setForm(c)}>Edit</button>
                <button className="mini wide" onClick={() => remove(c.slug, c.name)}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form ? (
        <DepartmentForm department={form.name ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); toast("Department saved"); cats.reload(); }} />
      ) : null}
    </>
  );
}

/* ── brands ───────────────────────────────────────────────────── */

function Brands() {
  const brands = useData("/admin/cms/brands");
  const toast = useToast();
  const [form, setForm] = useState<any>(null);

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Brands</h1>
          <p>The brands you carry. They feed the brand row on the shop.</p>
        </div>
        <button className="btn dark" onClick={() => setForm({})}>+ New brand</button>
      </div>
      {brands.loading ? <Loading /> : brands.error ? <Failed message={brands.error} onRetry={brands.reload} /> : (
        <div className="tiles">
          {(brands.data?.brands || []).map((b: any) => (
            <div key={b.id} className="tile">
              <img src={pic(b.imageUrl || b.logo)} alt={b.name} />
              <div className="b"><b>{b.name}</b><span>{b.status || (b.visible === false ? "hidden" : "active")}</span></div>
              <div className="ctl">
                <span className={"badge " + (b.visible === false ? "mut" : "ok")}>
                  {b.visible === false ? "hidden" : "visible"}
                </span>
                <button className="mini" style={{ marginLeft: "auto" }} onClick={() => setForm(b)}>Edit</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form ? (
        <BrandForm brand={form.name ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); toast("Brand saved"); brands.reload(); }} />
      ) : null}
    </>
  );
}

/* ── products ─────────────────────────────────────────────────── */

function Products() {
  const list = useData("/admin/catalog/products?limit=200");
  const toast = useToast();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<any>(null);
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [full, setFull] = useState<any>(null);   // the whole form, one product
  const [creating, setCreating] = useState(false);

  const products: any[] = useMemo(() => {
    const all = list.data?.products || [];
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((p: any) =>
      (p.title || "").toLowerCase().includes(needle) || (p.sku || "").toLowerCase().includes(needle));
  }, [list.data, q]);

  function edit(p: any) {
    setOpen(p);
    setPrice(String(p.price ?? ""));
    setStock(String(p.stock ?? ""));
  }

  async function save() {
    try {
      await A.api("/admin/catalog/product", {
        method: "PATCH",
        body: JSON.stringify({ id: open.id, price: Number(price), stock: Number(stock) }),
      });
      toast("Saved — the shop shows it now");
      setOpen(null);
      list.reload();
    } catch (err: any) {
      toast(err.message, true);
    }
  }

  if (creating || full) {
    return <ProductForm product={full} onClose={() => { setCreating(false); setFull(null); }}
      onSaved={() => { setCreating(false); setFull(null); list.reload(); }} />;
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Products</h1>
          <p>{products.length} products in your own catalogue. Change a price and the shop changes with it.</p>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <button className="btn dark" onClick={() => { setFull(null); setCreating(true); }}>+ New product</button>
      </div>
      <div className="search">
        <span>⌕</span>
        <input placeholder="Search a product or code" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card">
        <div className="cb tight">
          {list.loading ? <Loading /> : list.error ? <Failed message={list.error} onRetry={list.reload} /> :
            products.map((p: any) => (
              <button key={p.id} className="row" onClick={() => edit(p)}>
                <img src={pic(p.image)} alt="" />
                <div className="t"><b>{p.title}</b><span>{p.category} · {p.status}</span></div>
                <div className="r">{A.money(p.price)}<small>{p.stock} in stock</small></div>
              </button>
            ))}
        </div>
      </div>

      {open ? (
        <Sheet title={open.title} sub="These numbers are what the shop sells at." onClose={() => setOpen(null)}>
          <label className="label">Price</label>
          <input className="input" style={{ marginBottom: 12 }} value={price}
            onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
          <label className="label">How many you have</label>
          <input className="input" style={{ marginBottom: 14 }} value={stock}
            onChange={(e) => setStock(e.target.value)} inputMode="numeric" />
          <button className="btn dark full" onClick={save}>Save changes</button>
          <button className="btn full" style={{ marginTop: 8 }}
            onClick={() => { const p = open; setOpen(null); setFull(p); }}>
            Edit everything else
          </button>
        </Sheet>
      ) : null}
    </>
  );
}

/* ── orders ───────────────────────────────────────────────────── */

function Orders() {
  const orders = useData("/admin/orders?limit=100");
  const toast = useToast();
  const rows: any[] = orders.data?.orders || [];

  async function act(order: any, action: string) {
    try {
      await A.api("/admin/order/" + action, {
        method: "POST",
        body: JSON.stringify({ id: order.id }),
      });
      toast("Order updated");
      orders.reload();
    } catch (err: any) {
      toast(err.message, true);
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Orders</h1>
          <p>{rows.length} orders · {A.money(orders.data?.gmv)} in total.</p>
        </div>
      </div>
      <div className="card">
        <div className="cb tight">
          {orders.loading ? <Loading /> : orders.error ? <Failed message={orders.error} onRetry={orders.reload} /> :
            rows.length === 0 ? (
              <div className="empty"><b>No orders yet</b>They appear here the moment someone buys.</div>
            ) : rows.map((o: any) => (
              <div key={o.id} className="row" style={{ cursor: "default" }}>
                <div className="t">
                  <b>{o.id} · {o.customer || o.email || "customer"}</b>
                  <span>{o.status} · {A.when(o.createdAt || o.date)}</span>
                </div>
                <div className="r">{A.money(o.total)}</div>
                {o.status !== "cancelled" ? (
                  <>
                    <button className="btn ghost sm" onClick={() => act(o, "resend")}>Resend</button>
                    <button className="btn danger sm" onClick={() => {
                      if (window.confirm("Cancel this order? The customer is told.")) act(o, "cancel");
                    }}>Cancel</button>
                  </>
                ) : null}
              </div>
            ))}
        </div>
      </div>
    </>
  );
}

/* ── switches ─────────────────────────────────────────────────── */

function Switches() {
  const toggles = useData("/admin/toggles");
  const toast = useToast();
  const rows: any[] = toggles.data?.toggles || [];

  async function flip(row: any) {
    try {
      await A.api("/admin/toggles", {
        method: "POST",
        body: JSON.stringify({ key: row.key, enabled: !row.enabled }),
      });
      toast(`${row.label} ${row.enabled ? "off" : "on"}`);
      toggles.reload();
    } catch (err: any) {
      toast(err.message, true);
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <h1>Shop settings</h1>
          <p>What the shop is allowed to do.</p>
        </div>
      </div>
      <div className="card">
        <div className="cb tight">
          {toggles.loading ? <Loading /> : toggles.error ? <Failed message={toggles.error} onRetry={toggles.reload} /> :
            rows.map((row: any) => (
              <div key={row.key} className="row" style={{ cursor: "default" }}>
                <div className="t"><b>{row.label}</b>
                  <span style={{ whiteSpace: "normal" }}>{row.description}</span></div>
                <div className={"toggle " + (row.enabled ? "on" : "")} onClick={() => flip(row)} />
              </div>
            ))}
        </div>
      </div>
    </>
  );
}

/* ── the shell ────────────────────────────────────────────────── */


function Tabs({ tabs }: { tabs: Array<[string, any]> }) {
  const [i, setI] = useState(0);
  return (
    <>
      <div className="seg" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
        {tabs.map(([label], j) => (
          <button key={label} className={"btn" + (i === j ? " dark" : "")} onClick={() => setI(j)}>
            {label}
          </button>
        ))}
      </div>
      {tabs[i] ? tabs[i][1] : null}
    </>
  );
}

/* ── the merged screens: one job each, tabs inside ───────────────────────
   Nothing was deleted in the merge. Every screen the old console had is a tab
   of exactly one destination, so there is one door per job and no duplicates.
   ───────────────────────────────────────────────────────────────────────── */

function Overview({ go }: { go: (route: string) => void }) {
  return <Tabs tabs={[["Today", <Home go={go} />], ["Analytics", <Analytics />]]} />;
}
function Library() {
  return <Tabs tabs={[["Files", <Photos />], ["Banners", <Banners />], ["Adverts", <Adverts />]]} />;
}
function Catalogue() {
  return <Tabs tabs={[["Products", <Products />], ["Departments", <Departments />],
    ["Brands", <Brands />], ["Collections", <Collections />]]} />;
}
function OrdersScreen() {
  return <Tabs tabs={[["Orders", <Orders />], ["Refunds", <Refunds />]]} />;
}
function Money() {
  return <Tabs tabs={[["Payments", <Payments />], ["Payouts", <Payouts />]]} />;
}
function PeopleScreen() {
  return <Tabs tabs={[["Customers", <People />], ["Team", <Team />]]} />;
}
function Activity() {
  return <Tabs tabs={[["Changes", <AuditLog />], ["Problems", <Errors />]]} />;
}
function Sellers() {
  return (
    <Tabs tabs={[
      ["Sellers", <ComingSoon title="Sellers"
        what="Everyone who sells on the shop: their details, products, orders and payout account."
        waiting="Waiting for the seller phase. When it opens this becomes the place a seller is managed: their profile, their products to approve, their reviews and followers, and the errors they hit." />],
      ["Applications", <ComingSoon title="Seller applications"
        what="People who asked to sell here, and the decision on each."
        waiting="Waiting for the seller phase, which turns applications on." />],
      ["Product approval", <Review />],
    ]} />
  );
}

const NAV: Array<[string, Array<[string, string]>]> = [
  ["The shop", [["overview", "Overview"], ["pages", "Pages"], ["library", "Library"]]],
  ["Selling", [["catalogue", "Catalogue"], ["promotions", "Promotions"],
               ["orders", "Orders"], ["sellers", "Sellers"]]],
  ["Business", [["money", "Money"], ["people", "People"]]],
  ["Running it", [["activity", "Activity"], ["settings", "Settings"]]],
];

/** A running number for every place, so the menu reads as a list and not a wall. */
const ORDER = NAV.flatMap(([, items]) => items.map(([key]) => key));
const numberOf = (key: string) => ORDER.indexOf(key) + 1;

function readHash(): string {
  if (typeof window === "undefined") return "home";
  return window.location.hash.replace(/^#\/?/, "") || "home";
}

export default function Console() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [route, setRoute] = useState("home");
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [menu, setMenu] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    setSignedIn(!!A.getToken());
    setRoute(readHash());
    setReady(true);
    const onHash = () => setRoute(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = before; };
  }, [menu]);

  useEffect(() => {
    if (!signedIn) return;
    A.api("/admin/cms/pages")
      .then((d: any) => setCounts((c) => ({ ...c, pages: (d?.pages || []).length })))
      .catch(() => {});
    A.api("/admin/orders")
      .then((d: any) =>
        setCounts((c) => ({ ...c, orders: typeof d?.total === "number" ? d.total : (d?.orders || []).length })))
      .catch(() => {});
  }, [signedIn]);

  const go = useCallback((next: string) => {
    window.location.hash = "#/" + next;
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);

  const showToast = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  if (!ready) return null;
  if (!signedIn) return <SignIn onDone={() => setSignedIn(true)} />;

  const [head, id] = route.split("/");
  const active = head;

  let body: React.ReactNode = null;
  if (head === "home") body = <Home go={go} />;
  else if (head === "pages") body = <Pages go={go} />;
  else if (head === "page" && id) body = <Editor id={id} go={go} />;
  else if (head === "media") body = <Photos />;
  else if (head === "departments") body = <Departments />;
  else if (head === "brands") body = <Brands />;
  else if (head === "products") body = <Products />;
  else if (head === "orders") body = <Orders />;
  else if (head === "switches") body = <Switches />;
  else if (head === "overview" || head === "home" || head === "analytics") body = <Overview go={go} />;
  else if (head === "promotions" || head === "sales") body = <Promotions />;
  else if (head === "library" || head === "banners" || head === "adverts") body = <Library />;
  else if (head === "catalogue" || head === "collections" || head === "review") body = <Catalogue />;
  else if (head === "orders" || head === "refunds") body = <OrdersScreen />;
  else if (head === "money" || head === "payments" || head === "payouts") body = <Money />;
  else if (head === "people" || head === "team") body = <PeopleScreen />;
  else if (head === "activity" || head === "audit" || head === "errors") body = <Activity />;
  else if (head === "sellers" || head === "applications") body = <Sellers />;
  else if (head === "settings" || head === "switches") body = <Switches />;
  else body = <Home go={go} />;

  return (
    <ToastCtx.Provider value={showToast}>
      <header className="bar">
        <div className="logo-mark">F</div>
        <div className="logo-name">Ferixas</div>
        <div className="grow" />
        <button className="btn ghost sm" onClick={() => { A.clearToken(); setSignedIn(false); }}>
          Sign out
        </button>
        <div className="avatar">AS</div>
      </header>

      <div className="shell">
        <aside className="side">
          {NAV.map(([group, items]) => (
            <div className="grp" key={group}>
              <b>{group}</b>
              {items.map(([key, label]) => (
                <button key={key} className={"nav " + (active === key ? "on" : "")}
                  onClick={() => go(key)}>
                  <em>{String(numberOf(key)).padStart(2, "0")}</em>
                  <span>{label}</span>
                  {counts[key] ? <span className="n">{counts[key]}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </aside>
        <main className="main">{body}</main>
      </div>

      <nav className="tabbar">
        {[["overview", "Home"], ["pages", "Pages"], ["catalogue", "Products"],
          ["people", "People"], ["menu", "Menu"]].map(([key, label]) => (
          <button key={key} className={active === key ? "on" : ""}
            onClick={() => (key === "menu" ? setMenu(true) : go(key))}>
            {label}
          </button>
        ))}
      </nav>

      {menu ? (
        <div className="mroot" onClick={(e) => { if (e.target === e.currentTarget) setMenu(false); }}>
          <div className="mscrim" onClick={() => setMenu(false)} />
          <div className="msheet" role="dialog" aria-modal="true" aria-label="Everything in the console">
            <div className="mgrab"><i /></div>
            <div className="mhead">
              <b>Everything in the console</b>
              <button className="mclose" onClick={() => setMenu(false)}>Close</button>
            </div>
            <div className="mbody">
              {NAV.map(([group, items]) => (
                <div key={group}>
                  <div className="mgrp">{group}</div>
                  {items.map(([key, label]) => (
                    <button key={key} className={"mrow " + (active === key ? "on" : "")}
                      onClick={() => { setMenu(false); go(key); }}>
                      <em>{String(numberOf(key)).padStart(2, "0")}</em>
                      <span>{label}</span>
                      {counts[key] ? <span className="c">{counts[key]}</span> : null}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="mfoot">
              <span>Signed in as the owner</span>
              <button className="mclose" onClick={() => { setMenu(false); A.clearToken(); setSignedIn(false); }}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <div className={"toast " + (toast.bad ? "bad" : "")}>{toast.text}</div> : null}
    </ToastCtx.Provider>
  );
}
