"use client";

import { useCallback, useEffect, useState } from "react";
import * as A from "./api";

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
  const sales = useApi("/admin/promotions");
  const [openId, setOpenId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");

  const rows: any[] = sales.data?.sales || [];

  const loadDetail = useCallback(async (id: string) => {
    if (!id) { setDetail(null); return; }
    try {
      setDetail(await A.api("/admin/promotions/" + encodeURIComponent(id)));
      setPicked([]);
    } catch (e: any) {
      window.alert(e.message || "Could not open that promotion");
    }
  }, []);

  useEffect(() => { loadDetail(openId); }, [openId, loadDetail]);

  async function createSale() {
    const name = window.prompt("What is this promotion called? (You can rename it any time.)");
    if (!name) return;
    const days = Number(window.prompt("How many days should it run?", "7") || 0) || 7;
    setBusy("create");
    try {
      const now = new Date();
      const end = new Date(now.getTime() + days * 86400000);
      const made = await A.api("/admin/promotions", {
        method: "POST",
        body: JSON.stringify({
          name, status: "live",
          startsAt: now.toISOString(), endsAt: end.toISOString(),
          headline: "",
        }),
      });
      sales.reload();
      setOpenId(made?.sale?.id || "");
    } catch (e: any) {
      window.alert(e.message || "Could not create it");
    } finally { setBusy(""); }
  }

  async function addPicked() {
    if (!openId || !picked.length) return;
    const pct = Number(window.prompt(`Discount for these ${picked.length} products, in percent?`, "15") || 0);
    if (!pct || pct <= 0 || pct >= 100) return;
    setBusy("add");
    try {
      await A.api(`/admin/promotions/${encodeURIComponent(openId)}/items`, {
        method: "POST",
        body: JSON.stringify({ productIds: picked, discountPercent: pct }),
      });
      setPicked([]);
      await loadDetail(openId);
      sales.reload();
    } catch (e: any) {
      window.alert(e.message || "Could not add them");
    } finally { setBusy(""); }
  }

  async function patchItem(item: any, field: "price" | "label" | "percent" | "ends") {
    const current = field === "price" ? item.salePrice : field === "percent" ? item.discountPercent : field === "label" ? item.label : "";
    const answer = window.prompt(
      field === "price" ? `Sale price for ${item.title} (was ${money(item.price)})`
      : field === "percent" ? `Percent off ${item.title}`
      : field === "label" ? `Small label above ${item.title} (e.g. "Headphones")`
      : `Ends at for ${item.title}, e.g. 2027-01-02 18:00 (blank = with the sale)`,
      String(current ?? ""),
    );
    if (answer === null) return;
    const body: any = {};
    if (field === "price") body.salePrice = Number(answer);
    if (field === "percent") body.discountPercent = Number(answer);
    if (field === "label") body.label = answer;
    if (field === "ends") body.endsAt = answer ? new Date(answer.replace(" ", "T")).toISOString() : "";
    setBusy(item.id);
    try {
      await A.api(`/admin/promotions/${encodeURIComponent(openId)}/items/${encodeURIComponent(item.id)}`, {
        method: "PATCH", body: JSON.stringify(body),
      });
      await loadDetail(openId);
    } catch (e: any) {
      window.alert(e.message || "Could not save that");
    } finally { setBusy(""); }
  }

  async function removeItem(item: any) {
    if (!window.confirm(`Take ${item.title} out of this promotion? The product stays in the catalogue.`)) return;
    setBusy(item.id);
    try {
      await A.api(`/admin/promotions/${encodeURIComponent(openId)}/items/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      await loadDetail(openId);
      sales.reload();
    } catch (e: any) {
      window.alert(e.message || "Could not remove it");
    } finally { setBusy(""); }
  }

  const sale = detail?.sale;
  const items: any[] = sale?.items || [];
  const catalogue: any[] = detail?.catalogue || [];
  const visible = catalogue.filter(
    (p) => !filter || String(p.title || "").toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <>
      <Head
        title="Promotions"
        sub="A promotion is where the prices, the percentages and the drop times are set — per product. A section on the page only points at it, which is why one section can be renamed into anything."
        right={<button className="btn dark" onClick={createSale} disabled={busy === "create"}>
          {busy === "create" ? "Creating…" : "+ New promotion"}
        </button>}
      />

      <State loading={sales.loading} error={sales.error} again={sales.reload} />

      {!sales.loading && !sales.error && (
        <>
          {rows.length === 0 ? (
            <Empty>No promotions yet. Create one, then add products to it.</Empty>
          ) : (
            <Table cols={`${rows.length} promotion${rows.length === 1 ? "" : "s"}`} rows={rows} render={(s) => (
              <div
                className="row"
                key={s.id}
                onClick={() => setOpenId(openId === s.id ? "" : s.id)}
                style={{ cursor: "pointer", outline: openId === s.id ? "2px solid var(--ink)" : "none" }}
              >
                <div className="t">
                  <b>{s.name || "Untitled"}</b>
                  <span>{(s.items || []).length} products · ends {String(s.endsAt || "").slice(0, 16).replace("T", " ")}</span>
                </div>
                <span className="badge mut">{s.status}</span>
              </div>
            )} />
          )}

          {openId && sale && (
            <>
              <Table cols={`${items.length} products in "${sale.name}"`} rows={items} render={(i) => {
                const was = Number(i.price || 0);
                const now = Number(i.salePrice || 0);
                const pct = i.discountPercent || (was ? Math.round((1 - now / was) * 100) : 0);
                return (
                  <div className="row" key={i.id} style={{ cursor: "default", alignItems: "flex-start" }}>
                    <div className="t">
                      <b>{i.title}</b>
                      <span>
                        {i.label ? `${i.label} · ` : ""}was {money(was)} → {money(now)} · −{pct}%
                        {i.endsAt ? ` · ends ${String(i.endsAt).slice(0, 16).replace("T", " ")}` : ""}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <button className="btn" onClick={() => patchItem(i, "percent")} disabled={busy === i.id}>%</button>
                      <button className="btn" onClick={() => patchItem(i, "price")} disabled={busy === i.id}>Price</button>
                      <button className="btn" onClick={() => patchItem(i, "label")} disabled={busy === i.id}>Label</button>
                      <button className="btn" onClick={() => patchItem(i, "ends")} disabled={busy === i.id}>Ends</button>
                      <button className="btn" onClick={() => removeItem(i)} disabled={busy === i.id}>Remove</button>
                    </div>
                  </div>
                );
              }} />

              <div className="card" style={{ marginTop: 14 }}>
                <div className="ch" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <b style={{ flex: 1 }}>Add products from the catalogue</b>
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Search…"
                    style={{ padding: "6px 10px", border: "1px solid rgba(20,18,14,.2)", borderRadius: 6, fontSize: 13 }}
                  />
                  <button className="btn dark" onClick={addPicked} disabled={!picked.length || busy === "add"}>
                    {busy === "add" ? "Adding…" : `Add ${picked.length || ""} selected`}
                  </button>
                </div>
                <div className="cb tight">
                  {visible.length === 0 && <div className="empty">No products match that search.</div>}
                  {visible.map((p) => {
                    const inSale = items.some((i) => i.productId === p.id);
                    const selected = picked.includes(p.id);
                    return (
                      <label
                        className="row"
                        key={p.id}
                        style={{ cursor: inSale ? "default" : "pointer", opacity: inSale ? 0.45 : 1 }}
                      >
                        <div className="t" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                          <input
                            type="checkbox"
                            checked={selected || inSale}
                            disabled={inSale}
                            onChange={(e) =>
                              setPicked((prev) =>
                                e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                              )
                            }
                          />
                          <span>
                            <b>{p.title}</b>
                            <span>{money(p.price)}{inSale ? " · already in this promotion" : ""}</span>
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <Note>
                Pick products, then set one discount to start from — each one becomes its own row, and
                you can then give any single product its own percentage, price, label or earlier end time
                with the buttons above. Nothing here changes the catalogue price.
              </Note>
            </>
          )}

          {!openId && rows.length > 0 && (
            <Note>Open a promotion to add products to it and set what each product drops to.</Note>
          )}
        </>
      )}
    </>
  );
}

export function Collections() {
  const api = useApi("/admin/catalog/collections");
  const rows: any[] = api.data?.collections || [];
  return (
    <>
      <Head title="Collections" sub="Curated groups of products — the shelves customers browse by theme, not by department." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} collections`} rows={rows} render={(col) => (
          <div className="row" key={col.id} style={{ cursor: "default" }}>
            <div className="t">
              <b>{col.title || col.name}</b>
              <span style={{ whiteSpace: "normal" }}>{col.blurb || col.description || ""}</span>
            </div>
            <span className="badge mut">{col.status || (col.visible ? "visible" : "hidden")}</span>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && <Empty>No collections yet.</Empty>}
    </>
  );
}

export function Banners() {
  const api = useApi("/admin/cms/banners");
  const rows: any[] = api.data?.banners || [];
  return (
    <>
      <Head title="Banners" sub="The wide images that sit across the top of pages and departments." />
      <State loading={api.loading} error={api.error} again={api.reload} />
      {!api.loading && !api.error && rows.length > 0 && (
        <Table cols={`${rows.length} banners`} rows={rows} render={(b) => (
          <div className="row" key={b.id} style={{ cursor: "default" }}>
            <div className="t"><b>{b.title || b.id}</b><span>{b.placement || b.status || ""}</span></div>
          </div>
        )} />
      )}
      {!api.loading && !api.error && rows.length === 0 && (
        <Empty>No banners yet. Banners you upload land in the Library too.</Empty>
      )}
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
