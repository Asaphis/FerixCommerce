"use client";

import { useCallback, useEffect, useState } from "react";
import * as A from "./api";
import { CollectionForm } from "./taxonomy-form";
import { BannerForm } from "./banner-form";
import { PromotionForm } from "./promotion-form";

/* Screens the old console had, restored on this one.
   Every screen talks to an endpoint that already exists. If the server has no
   rows the screen says so plainly. Seller-side screens render as Coming soon
   and say what they wait for, so a gap is never mistaken for a bug. */

const money = (n: any) =>
  "$" + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function useApi(path: string) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    setLoading(true);
    A.api(path)
      .then((d) => { setData(d); setError(""); })
      .catch((e: any) => setError(e.message || "Could not load"))
      .finally(() => setLoading(false));
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load };
}

function Head({ title, sub, right }: { title: string; sub: string; right?: any }) {
  return (
    <div className="head">
      <div style={{ flex: 1 }}>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {right}
    </div>
  );
}

function Note({ children }: { children: any }) {
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="cb" style={{ padding: "14px 16px", whiteSpace: "normal", lineHeight: 1.5 }}>
        {children}
      </div>
    </div>
  );
}

function Empty({ children }: { children: any }) {
  return <div className="empty">{children}</div>;
}

function State({ loading, error, again }: { loading: boolean; error: string; again: () => void }) {
  if (loading) return <div className="cb"><div className="spin" /></div>;
  if (error)
    return (
      <div className="cb">
        <p style={{ whiteSpace: "normal" }}>{error}</p>
        <button className="btn dark" onClick={again}>Try again</button>
      </div>
    );
  return null;
}

function Table({ cols, rows, render }: { cols: string; rows: any[]; render: (r: any, i: number) => any }) {
  return (
    <div className="card">
      <div className="ch"><b>{cols}</b></div>
      <div className="cb tight">{rows.map(render)}</div>
    </div>
  );
}

/* ── People: the customer list, with the controls that go with it ──────── */

export function People() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const api = useApi("/admin/users" + (q ? "?search=" + encodeURIComponent(q) : ""));
  const rows: any[] = api.data?.users || [];
  const c = api.data?.counts || {};

  async function act(id: string, what: string, body: any, done: string) {
    setBusy(id + what);
    try {
      await A.api("/admin/users/" + what, { method: "POST", body: JSON.stringify({ id, ...body }) });
      api.reload();
      window.alert(done);
    } catch (e: any) {
      window.alert(e.message || "Did not work");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <Head
        title="People"
        sub="Everyone with an account on the shop, and what they are allowed to do."
      />
      <div className="stats">
        <div className="stat"><div className="k">Accounts</div><div className="v">{c.all ?? 0}</div><div className="d">registered</div></div>
        <div className="stat"><div className="k">Blocked</div><div className="v">{api.data?.blocked ?? 0}</div><div className="d">cannot sign in</div></div>
        <div className="stat"><div className="k">Lifetime value</div><div className="v">{money(api.data?.lifetime)}</div><div className="d">spent in total</div></div>
        <div className="stat"><div className="k">Orders</div><div className="v">{api.data?.orders ?? 0}</div><div className="d">placed by them</div></div>
      </div>
      <div className="search" style={{ marginTop: 12 }}>
        <input
          className="input"
          placeholder="Find by name or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols="Customer" rows={rows} render={(u) => (
          <div className="row" key={u.id} style={{ cursor: "default", alignItems: "flex-start" }}>
            <div className="t">
              <b>{u.name || "(no name)"}</b>
              <span style={{ whiteSpace: "normal" }}>{u.email}</span>
              <span style={{ whiteSpace: "normal", fontSize: 11 }}>
                Joined {String(u.createdAt || u.created_at || "—").slice(0, 10)} · Last seen{" "}
                {String(u.lastLoginAt || u.last_login_at || "never").slice(0, 10)} · Plan {u.plan || "free"}
                {u.isBlocked || u.blocked ? " · Blocked" : ""}
              </span>
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                <button className="btn" disabled={busy === u.id + "password-reset"}
                  onClick={() => act(u.id, "password-reset", {}, "Reset link sent to " + u.email)}>
                  Send reset
                </button>
                <button className="btn" disabled={busy === u.id + "block"}
                  onClick={() => act(u.id, "block", { blocked: !(u.isBlocked || u.blocked), reason: "Blocked from the console" },
                    (u.isBlocked || u.blocked) ? "Account unblocked" : "Account blocked")}>
                  {(u.isBlocked || u.blocked) ? "Unblock" : "Block"}
                </button>
                <button className="btn" disabled={busy === u.id + "plan"}
                  onClick={() => act(u.id, "plan", { plan: u.plan === "pro" ? "free" : "pro" },
                    "Plan changed to " + (u.plan === "pro" ? "free" : "pro"))}>
                  {u.plan === "pro" ? "Move to free" : "Move to pro"}
                </button>
              </div>
            </div>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No customers yet. Accounts appear here the moment someone registers on the shop.</Empty>
      )}
    </>
  );
}

/* ── Team, audit, errors ───────────────────────────────────────────────── */

export function Team() {
  const api = useApi("/admin/staff");
  const rows: any[] = api.data?.staff || [];
  return (
    <>
      <Head title="Team" sub="The people who can sign in here, and what each one is allowed to change." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <Table cols={`${rows.length} staff account${rows.length === 1 ? "" : "s"}`} rows={rows} render={(s) => (
          <div className="row" key={s.id} style={{ cursor: "default" }}>
            <div className="t">
              <b>{s.name} {s.protected ? <span className="badge ok">owner</span> : null}</b>
              <span>{s.email}</span>
            </div>
            <span className="badge mut">{s.role}</span>
          </div>
        )} />
      )}
      <Note>
        The owner account cannot be removed here, by design — that is the lock on this
        panel. Everyone else signs in with their own address and only sees what their role allows.
      </Note>
    </>
  );
}

export function AuditLog() {
  const api = useApi("/admin/audit?limit=100");
  const rows: any[] = api.data?.events || [];
  return (
    <>
      <Head title="Audit log" sub="Every change made in this console, who made it, and when." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <Table cols={`${rows.length} recent events`} rows={rows} render={(e) => (
          <div className="row" key={e.id} style={{ cursor: "default" }}>
            <div className="t">
              <b>{e.action}</b>
              <span style={{ whiteSpace: "normal" }}>{e.detail || e.target}</span>
            </div>
            <div style={{ textAlign: "right" }}>
              <span className="badge mut">{e.actorId}</span>
              <div style={{ fontSize: 11, marginTop: 4, color: "var(--muted)" }}>
                {String(e.at || "").replace("T", " ").slice(0, 16)}
              </div>
            </div>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && <Empty>Nothing has been changed yet.</Empty>}
    </>
  );
}

export function Errors() {
  const api = useApi("/admin/errors?limit=100");
  const rows: any[] = api.data?.errors || [];
  return (
    <>
      <Head title="Errors" sub="What broke on the shop, and which customer ran into it." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} errors`} rows={rows} render={(e) => (
          <div className="row" key={e.id} style={{ cursor: "default" }}>
            <div className="t">
              <b>{e.message || e.kind || "Error"}</b>
              <span style={{ whiteSpace: "normal" }}>{e.path || e.detail || ""}</span>
            </div>
            <div style={{ textAlign: "right" }}>
              <span className="badge mut">{e.userEmail || e.user || "anonymous"}</span>
              <div style={{ fontSize: 11, marginTop: 4, color: "var(--muted)" }}>
                {String(e.at || "").replace("T", " ").slice(0, 16)}
              </div>
            </div>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No errors recorded. Nothing has gone wrong since this log started.</Empty>
      )}
    </>
  );
}

/* ── Money: analytics, payments, payouts, refunds ──────────────────────── */

export function Analytics() {
  const api = useApi("/admin/analytics");
  const series: any[] = api.data?.series || [];
  const gmv = series.reduce((n, s) => n + Number(s.gmv || 0), 0);
  const orders = series.reduce((n, s) => n + Number(s.orders || 0), 0);
  const commission = series.reduce((n, s) => n + Number(s.commission || 0), 0);
  const peak = Math.max(1, ...series.map((s) => Number(s.gmv || 0)));
  return (
    <>
      <Head title="Analytics" sub="Sales over the last 30 days, day by day." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Sales</div><div className="v">{money(gmv)}</div><div className="d">last 30 days</div></div>
            <div className="stat"><div className="k">Orders</div><div className="v">{orders}</div><div className="d">last 30 days</div></div>
            <div className="stat"><div className="k">Commission</div><div className="v">{money(commission)}</div><div className="d">earned by the shop</div></div>
            <div className="stat"><div className="k">Days trading</div><div className="v">{series.filter((s) => Number(s.orders) > 0).length}</div><div className="d">with at least one order</div></div>
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <div className="ch"><b>Daily sales</b></div>
            <div className="cb" style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 120 }}>
              {series.map((s) => (
                <div key={s.date} title={`${s.date} · ${money(s.gmv)}`}
                  style={{
                    flex: 1,
                    minHeight: 2,
                    height: Math.max(2, (Number(s.gmv || 0) / peak) * 100) + "%",
                    background: Number(s.gmv) > 0 ? "var(--mint)" : "var(--line)",
                    borderRadius: 2,
                  }} />
              ))}
            </div>
          </div>
          {orders === 0 && <Note>No orders yet, so the bars are flat. This fills in as soon as the shop sells something.</Note>}
        </>
      )}
    </>
  );
}

export function Payments() {
  const api = useApi("/admin/payments");
  const d = api.data || {};
  const rows: any[] = d.transactions || [];
  return (
    <>
      <Head title="Payments" sub="Money taken on the shop, and what the provider has actually confirmed." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Gross</div><div className="v">{money(d.totals?.gross)}</div><div className="d">charged to customers</div></div>
            <div className="stat"><div className="k">Commission</div><div className="v">{money(d.totals?.commission)}</div><div className="d">the shop's share</div></div>
            <div className="stat"><div className="k">Refunded</div><div className="v">{money(d.totals?.refunds)}</div><div className="d">returned</div></div>
            <div className="stat"><div className="k">Net</div><div className="v">{money(d.totals?.net)}</div><div className="d">after refunds</div></div>
          </div>
          {rows.length > 0 && (
            <Table cols={`${rows.length} transactions`} rows={rows} render={(t) => (
              <div className="row" key={t.id} style={{ cursor: "default" }}>
                <div className="t"><b>{t.reference || t.id}</b><span>{t.status}</span></div>
                <b>{money(t.amount)}</b>
              </div>
            )} />
          )}
          {rows.length === 0 && <Empty>No payments recorded yet.</Empty>}
          {d.message && <Note>{d.message}</Note>}
        </>
      )}
    </>
  );
}

export function Payouts() {
  const api = useApi("/admin/payouts");
  const d = api.data || {};
  const rows: any[] = d.payouts || [];
  return (
    <>
      <Head title="Payouts" sub="What each seller is owed, and what has been paid out." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Pending</div><div className="v">{money(d.totals?.pending)}</div><div className="d">owed</div></div>
            <div className="stat"><div className="k">Paid</div><div className="v">{money(d.totals?.paid)}</div><div className="d">settled</div></div>
          </div>
          {rows.length > 0 && (
            <Table cols={`${rows.length} payouts`} rows={rows} render={(p) => (
              <div className="row" key={p.id} style={{ cursor: "default" }}>
                <div className="t"><b>{p.merchantName || p.seller}</b><span>{p.status}</span></div>
                <b>{money(p.amount)}</b>
              </div>
            )} />
          )}
          {rows.length === 0 && <Empty>No payouts yet. They are generated from orders, and there are none.</Empty>}
          {d.message && <Note>{d.message}</Note>}
        </>
      )}
    </>
  );
}

export function Refunds() {
  const api = useApi("/admin/refunds");
  const rows: any[] = api.data?.refunds || [];
  return (
    <>
      <Head title="Refunds" sub="Every refund issued, with the order it belongs to." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} refunds`} rows={rows} render={(r) => (
          <div className="row" key={r.id} style={{ cursor: "default" }}>
            <div className="t"><b>{r.orderId || r.id}</b><span style={{ whiteSpace: "normal" }}>{r.reason || ""}</span></div>
            <b>{money(r.amount)}</b>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No refunds issued. Nothing has been returned.</Empty>
      )}
      <Note>
        No payment provider is connected yet, so a refund records the decision and marks the
        order refunded. It does not move money by itself.
      </Note>
    </>
  );
}

/* ── Catalogue side: review, promotions, collections, banners, adverts ──── */

export function Review() {
  const api = useApi("/admin/review/queue");
  const rows: any[] = api.data?.items || [];
  const c = api.data?.counts || {};
  return (
    <>
      <Head title="Review queue" sub="Seller products waiting for a yes or a no before they appear on the shop." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Waiting</div><div className="v">{c.pending_review ?? 0}</div><div className="d">need a decision</div></div>
            <div className="stat"><div className="k">Submitted</div><div className="v">{c.all ?? 0}</div><div className="d">in total</div></div>
          </div>
          {rows.length > 0 && (
            <Table cols={`${rows.length} waiting`} rows={rows} render={(p) => (
              <div className="row" key={p.id} style={{ cursor: "default" }}>
                <div className="t"><b>{p.title}</b><span>{p.merchantName || "seller"}</span></div>
                <span className="badge mut">{p.status}</span>
              </div>
            )} />
          )}
          {rows.length === 0 && (
            <Empty>Nothing waiting. Seller submissions land here when the seller phase opens.</Empty>
          )}
        </>
      )}
    </>
  );
}

export function Promotions() {
  const api = useApi("/admin/promotions");
  const rows: any[] = api.data?.sales || [];
  const [form, setForm] = useState<any>(null);
  const [note, setNote] = useState("");

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete “${name}”? Any products on it go back to their normal price.`)) return;
    setNote("");
    try {
      await A.api("/admin/promotions", { method: "DELETE", body: JSON.stringify({ id }) });
      api.reload();
    } catch (err: any) {
      setNote(err.message || "Could not delete.");
    }
  }

  /* what the shop will actually do with it, from the dates */
  function when(s: any) {
    if (s.status === "draft") return { label: "draft", tone: "mut" };
    const now = Date.now();
    const start = new Date(s.startsAt).getTime();
    const end = new Date(s.endsAt).getTime();
    if (Number.isFinite(end) && end < now) return { label: "ended", tone: "mut" };
    if (Number.isFinite(start) && start > now) return { label: "scheduled", tone: "mut" };
    return { label: "live", tone: "ok" };
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <Head title="Promotions" sub="Sale prices for a set of products between two dates. The normal price returns on its own." />
        </div>
        <button className="btn dark" onClick={() => setForm({})}>+ New promotion</button>
      </div>
      <State loading={api.loading} error={api.error} again={api.reload} />
      {note ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{note}</p> : null}
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} promotions`} rows={rows} render={(s) => {
          const state = when(s);
          const starts = new Date(s.startsAt);
          const ends = new Date(s.endsAt);
          const desc = Number.isFinite(starts.getTime()) && Number.isFinite(ends.getTime())
            ? `${starts.toLocaleDateString()} → ${ends.toLocaleDateString()}`
            : "dates not set";
          return (
            <div className="row" key={s.id} style={{ cursor: "default" }}>
              <div className="t">
                <b>{s.name || s.id}</b>
                <span style={{ whiteSpace: "normal" }}>{desc} · {(s.items || []).length} products</span>
              </div>
              <span className={"badge " + state.tone}>{state.label}</span>
              <button className="mini" onClick={() => setForm(s)}>Edit</button>
              <button className="mini wide" onClick={() => remove(s.id, s.name || s.id)}>Remove</button>
            </div>
          );
        }} />
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No promotions yet. Nothing is discounted until you add one.</Empty>
      )}
      {form ? (
        <PromotionForm sale={form.id ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); setNote(""); api.reload(); }} />
      ) : null}
    </>
  );
}

export function Collections() {
  const api = useApi("/admin/catalog/collections");
  const rows: any[] = api.data?.collections || [];
  const [form, setForm] = useState<any>(null);
  const [note, setNote] = useState("");

  async function remove(slug: string, name: string) {
    if (!window.confirm(`Delete ${name}? Products keep existing but leave this shelf.`)) return;
    setNote("");
    try {
      await A.api("/admin/catalog/collection", { method: "DELETE", body: JSON.stringify({ slug }) });
      api.reload();
    } catch (err: any) {
      /* the server refuses to delete a shelf that still holds products */
      setNote(err.message || "Could not delete.");
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <Head title="Collections" sub="Curated groups of products — the shelves customers browse by theme, not by department." />
        </div>
        <button className="btn dark" onClick={() => setForm({})}>+ New collection</button>
      </div>
      <State loading={api.loading} error={api.error} again={api.reload} />
      {note ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{note}</p> : null}
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} collections`} rows={rows} render={(col) => (
          <div className="row" key={col.id} style={{ cursor: "default" }}>
            <div className="t">
              <b>{col.title || col.name}</b>
              <span style={{ whiteSpace: "normal" }}>{col.blurb || col.description || ""}</span>
            </div>
            <span className="badge mut">{col.count ?? 0} products</span>
            <span className="badge mut">{col.status || (col.visible ? "visible" : "hidden")}</span>
            <button className="mini" onClick={() => setForm(col)}>Edit</button>
            <button className="mini wide" onClick={() => remove(col.slug, col.name)}>Remove</button>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && <Empty>No collections yet.</Empty>}
      {form ? (
        <CollectionForm collection={form.name ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); setNote(""); api.reload(); }} />
      ) : null}
    </>
  );
}

export function Banners() {
  const api = useApi("/admin/cms/banners");
  const rows: any[] = api.data?.banners || [];
  const [form, setForm] = useState<any>(null);
  const [note, setNote] = useState("");

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete the banner “${name}”? Any section pointing at it will fall back to its own media.`)) return;
    setNote("");
    try {
      await A.api("/admin/cms/banner", { method: "DELETE", body: JSON.stringify({ id }) });
      api.reload();
    } catch (err: any) {
      setNote(err.message || "Could not delete.");
    }
  }

  return (
    <>
      <div className="head">
        <div style={{ flex: 1 }}>
          <Head title="Banners" sub="Wide pictures and videos with words over them. Build one here, then use it in a hero section or reuse it by name." />
        </div>
        <button className="btn dark" onClick={() => setForm({})}>+ New banner</button>
      </div>
      <State loading={api.loading} error={api.error} again={api.reload} />
      {note ? <p style={{ color: "#b42318", fontSize: 12.5, margin: "0 0 10px" }}>{note}</p> : null}
      {!api.loading && !api.error && rows.length > 0 && (
        <div className="tiles">
          {rows.map((b: any) => (
            <div key={b.id} className="tile">
              {b.mediaUrl
                ? <img src={A.photo(b.mediaUrl)} alt={b.headline || b.id} />
                : <div style={{ height: 96, background: "var(--line-soft, #eee)" }} />}
              <div className="b">
                <b>{b.headline || b.eyebrow || b.id}</b>
                <span>{b.kind === "video" ? "Video" : "Picture"} · {b.position ?? 0}</span>
              </div>
              <div className="ctl">
                <span className={"badge " + (b.active === false ? "mut" : "ok")}>
                  {b.active === false ? "off the shop" : "live"}
                </span>
                <button className="mini" style={{ marginLeft: "auto" }} onClick={() => setForm(b)}>Edit</button>
                <button className="mini wide" onClick={() => remove(b.id, b.headline || b.eyebrow || b.id)}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No banners yet. A banner you upload also lands in the Library.</Empty>
      )}
      {form ? (
        <BannerForm banner={form.id ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); setNote(""); api.reload(); }} />
      ) : null}
    </>
  );
}

export function Adverts() {
  const api = useApi("/admin/cms/adverts");
  const rows: any[] = api.data?.adverts || [];
  const c = api.data?.counts || {};
  return (
    <>
      <Head title="Adverts" sub="Paid placements shown inside the shop, and whether they are running." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && (
        <>
          <div className="stats">
            <div className="stat"><div className="k">Adverts</div><div className="v">{c.total ?? 0}</div><div className="d">created</div></div>
            <div className="stat"><div className="k">Running</div><div className="v">{c.running ?? 0}</div><div className="d">live now</div></div>
            <div className="stat"><div className="k">On Explore</div><div className="v">{c.explore ?? 0}</div><div className="d">shown there</div></div>
          </div>
          {rows.length > 0 && (
            <Table cols={`${rows.length} adverts`} rows={rows} render={(a) => (
              <div className="row" key={a.id} style={{ cursor: "default" }}>
                <div className="t"><b>{a.title || a.id}</b><span>{a.status}</span></div>
              </div>
            )} />
          )}
          {rows.length === 0 && <Empty>No adverts yet.</Empty>}
        </>
      )}
    </>
  );
}

/* ── Not built yet, and honest about it ─────────────────────────────────── */

export function ComingSoon({ title, what, waiting }: { title: string; what: string; waiting: string }) {
  return (
    <>
      <Head title={title} sub={what} right={<span className="badge mut">Coming soon</span>} />
      <div className="card">
        <div className="cb" style={{ whiteSpace: "normal", lineHeight: 1.6 }}>
          <p style={{ margin: 0 }}>This screen is not live yet.</p>
          <p style={{ margin: "10px 0 0", color: "var(--muted)" }}>{waiting}</p>
        </div>
      </div>
      <Note>
        Nothing here is broken. The shop does not sell on behalf of other sellers yet, so there is
        nothing truthful to show. It opens when the seller phase is switched on.
      </Note>
    </>
  );
}
