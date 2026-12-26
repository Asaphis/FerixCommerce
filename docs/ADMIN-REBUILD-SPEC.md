# Ferixas Admin Console — Rebuild Specification

Status: proposed. Nothing is deleted until this is agreed.
Scope: platform admin console only. Seller/merchant workspace is out of scope, as agreed.

---

## 1. What exists today (measured, not estimated)

| Item | Count |
|---|---|
| Page routes | 28 |
| Total page code | 5,241 lines |
| Admin API endpoints | 57 paths on `/admin/*` |
| Navigation groups | 6 |
| Roles | 5 (owner, admin, content, ops, merchant) |
| Settings fields | 8 |

Route inventory:

```
/                      /orders        /users        /users/[id]
/analytics             /payments      /merchants    /merchants/[id]
/audit                 /payouts       /catalog      /catalog/new
/settings              /review        /catalog/[slug]
/team                  /promotions    /brands       /departments
/cms                   /cms/media     /cms/adverts  /cms/collections
/cms/banners           /cms/brands    /cms/categories
/cms/sections          /cms/pages/[id]  /cms/pages/[id]/[sectionId]
/login                 /profile-requests (redirect)
```

### Why it needs replacing

1. **Settings are decorative.** Only 8 fields, and until the last fix `currency`, `taxRatePct` and `freeShippingOver` were stored but never read. No payment, email, shipping, tax or locale configuration exists at all.
2. **The CMS section editor is 527 lines** on one screen — layout, palette, media, scheduling and product assignment in one form. It is the single most complex screen in the product.
3. **Addresses contradict each other.** `/departments` re-exports `/cms/categories`; `/cms/brands` redirects to `/brands`; `/profile-requests` redirects to `/review?tab=profiles`. Three addresses for two jobs.
4. **Records and layout are mixed.** Products live under `/catalog`, their display configuration under `/cms`. Adding a product and controlling where it appears are two different mental models.
5. **Read-only where it matters.** Orders, payments and payouts are tables you cannot act on.
6. **Missing entirely:** payment providers, coupons, shipping zones, tax rules, email templates, inventory adjustments, review moderation, order status transitions.
7. **A live contradiction:** `/admin/order/refund` refuses (409, "unavailable until a provider is connected") while `/admin/refunds` records and returns 200. Only one of these can be true.

---

## 2. What gets deleted

All 28 page routes and their components under `WebPhase/admin/`, plus:

- `components/ops/*` (26 files) — the old palette, section builder, merchant forms, table shell
- `components/ui/*` (53 files) — replaced with a smaller, owned set
- `lib/api.ts`, `lib/data.ts`, `lib/actions.ts` — rewritten against the final endpoint list

**Kept, not deleted:**
- The entire `Backend` and its 57 endpoints. The API is sound; the console is what failed.
- `WebPhase/marketplace` (storefront) — untouched.

**Recoverable:** the old console is committed at `7f1ab96`. A tag `console-v1-final` will be created before deletion so it can be inspected or partly reused.

---

## 3. New information architecture

Six areas. Every destination answers "what do I do here".

```
Overview        Dashboard · Alerts
Catalogue       Products · Categories · Collections · Brands · Inventory
Content         Pages · Media library · Campaigns
Commerce        Orders · Payments · Refunds · Payouts
Customers       Customers · Reviews · Segments
Settings        General · Locale & Currency · Tax & Shipping
                Payment providers · Email · Switches · Team · Audit
```

Rules applied:
- A **record** lives in exactly one place. Categories and Brands are records, so they sit in Catalogue, not under Content. Content arranges pages; it never owns records.
- **Actions never get their own destination.** "Add product" is a button on Products.
- **One name per thing** everywhere: "Category" in the console, "department" only in storefront copy.

---

## 4. Page specifications

Every page below lists: route · what it shows · actions · permission · data source.
`[exists]` = endpoint already on the API. `[new]` = must be built.

### 4.1 Overview — `/`
- Four readouts: revenue today, orders today, new customers, open issues (errors in last 24h + pending approvals).
- A 30-day revenue sparkline and a "needs attention" list (failed orders, low stock, unreviewed products).
- Permission: any signed-in staff. Data: `[exists] /admin/analytics`, `[exists] /admin/errors`.

### 4.2 Catalogue — `/catalog`
- Table: image, title, SKU, price, stock, status, category, updated.
- Search by title/SKU; filter by status, category, stock state; sort by price/stock/updated.
- Bulk select → publish, unpublish, adjust stock, reassign category.
- Actions: Add product, Import, Export CSV.
- Permission: `catalog.manage`. Data: `[exists] /admin/catalog/products`.

### 4.3 Product editor — `/catalog/[id]`, `/catalog/new`
Four tabs, one save bar (this is the screen that replaces the 527-line CMS section editor):
1. **Details** — title, slug, description (rich text), brand, category, tags
2. **Pricing & stock** — price, compare-at, cost, SKU, stock, low-stock threshold; stock edits write an inventory log entry `[new] /admin/inventory/adjust`
3. **Media** — drag-drop gallery, alt text per image, reorder
4. **Placement** — which page sections include this product, read-only links to the section that owns it
- Permission: `catalog.manage`.

### 4.4 Categories — `/catalog/categories`
- Ordered list with drag handle, name, slug, product count, visible toggle, hero image.
- Actions: add, rename, reorder, delete (refused if it holds products).
- Permission: `catalog.manage`. Data: `[exists] /admin/catalog/categories`.

### 4.5 Collections — `/catalog/collections`
- List with cover, name, product count, rule (manual or automatic), visibility.
- Permission: `catalog.manage`. Data: `[exists] /admin/catalog/collections`.

### 4.6 Brands — `/catalog/brands`
- Grid of brand cards: logo, name, product count, visible toggle, position.
- Permission: `catalog.manage`. Data: `[exists] /admin/cms/brands`.

### 4.7 Inventory — `/catalog/inventory`
- Table: product, SKU, on hand, committed, available, low-stock threshold, state.
- Filter: low stock, out of stock, all.
- Action: adjust stock with a reason (writes `InventoryLog`). `[new] /admin/inventory`, `[new] /admin/inventory/adjust`
- Permission: `catalog.manage`.

### 4.8 Pages (CMS) — `/content/pages`
- List: title, address, status (published/draft), sections count, last edited, editor.
- Actions: open, duplicate, unpublish, preview.
- Permission: `cms.manage`. Data: `[exists] /admin/cms/documents`.

### 4.9 Page editor — `/content/pages/[id]`
Split view: **section list on the left, live preview on the right, properties panel on the bottom** — never all three in one form.
- Section list: drag to reorder, eye to hide, duplicate, delete.
- Add section: pick from a palette grouped by family (Hero, Product feed, Category, Editorial, Promo, Store).
- Properties panel tabs: **Content · Layout · Products · Schedule**.
- Save publishes live, with an explicit "Publish now / Save draft" pair.
- Permission: `cms.manage`. Data: `[exists] /admin/cms/page`, `[exists] /admin/cms/page/content`.

### 4.10 Media library — `/content/media`
- Grid with search, tag filter, upload, delete, copy URL, used-by panel.
- Permission: `media.manage`. Data: `[exists] /admin/media`.

### 4.11 Campaigns — `/content/campaigns`
- Flash sales and scheduled promotions: name, window, discount, products, live state.
- Permission: `promotions.manage`. Data: `[exists] /admin/promotions`.

### 4.12 Orders — `/commerce/orders`
- Table: number, customer, total, payment state, fulfilment state, placed, items.
- Search by number/email; filter by state and date range.
- Row opens a drawer: items, address, timeline, totals.
- Actions: fulfil, mark shipped (with tracking), cancel, refund (hands off to Refunds), resend confirmation, add internal note.
- One refund semantic only: **recording a refund never claims money moved while no provider is connected** — the UI states which it is.
- Permission: `orders.view` / `orders.manage`. Data: `[exists] /admin/orders`, `[exists] /admin/order/{action}`, `[new] /admin/order/status`.

### 4.13 Payments — `/commerce/payments`
- Totals, transaction table, and — the part that does not exist — **provider connection state**.
- If no provider: a clear banner "No payment provider connected. Checkout is refused." with a link to Settings → Payment providers.
- Permission: `payments.view`. Data: `[exists] /admin/payments`.

### 4.14 Refunds — `/commerce/refunds`
- Table: refund id, order, customer, amount, reason, state (recorded / provider-refunded), issued by, date.
- Action: issue refund against a paid order, partial allowed, never beyond the total.
- Permission: `payments.manage`. Data: `[exists] /admin/refunds`.

### 4.15 Payouts — `/commerce/payouts`
- Merchant balances, cadence, payout history.
- Permission: `payouts.view`. Data: `[exists] /admin/payouts`.

### 4.16 Customers — `/customers`
Table columns: **name · email · signed up · last login · plan · orders · spent · state**.
- Search by name, email or phone. Segments: all, VIP, returning, new, blocked.
- Bulk: block, unblock, change plan, export.
- Permission: `customer.view` / `customer.manage`. Data: `[exists] /admin/users`.

### 4.17 Customer detail — `/customers/[id]`
- Header: name, email, plan, state, joined, last login.
- Actions (each audited): **View as customer** (read-only, 30 min), **Send password reset**, **Block / Unblock** with reason, **Change plan**.
- Tabs: Orders, Addresses, Reviews, Sessions, Audit (what was done to this account).
- View-as shows a persistent banner with operator name and a "Stop viewing" button; every write is refused server-side.
- Permission: `customer.manage`. Data: `[exists] /admin/user`, `[exists] /admin/users/block`, `[exists] /admin/users/password-reset`, `[exists] /admin/users/plan`, `[exists] /admin/impersonate`.

### 4.18 Reviews — `/customers/reviews`
- Moderation queue: product, author, rating, text, state. Approve, hide, reply.
- Permission: `customer.manage`. Data: `[new] /admin/reviews`.

### 4.19 Settings hub — `/settings`
Tabs, each a real endpoint:
1. **General** — platform name, support email, logo. `[exists]`
2. **Locale & Currency** — currency code, locale, price format. Drives storefront rendering. `[new] /admin/settings/locale`
3. **Tax & Shipping** — tax rate, free-delivery threshold, delivery options with price and estimate. `[exists]` partially, `[new]` zones
4. **Payment providers** — see 4.20
5. **Email** — sender, provider key, templates for welcome / reset / order confirmation. `[new]`
6. **Switches** — the six feature toggles plus new ones. `[exists] /admin/toggles`
7. **Team & roles** — staff list, invite, change role, protected owner marked and undeletable. `[exists] /admin/staff`
8. **Audit log** — every change with actor, action, target, timestamp. `[exists] /admin/audit`

### 4.20 Payment providers — `/settings/payments`
The screen that makes payment dynamic instead of an env var.
- Provider cards: Paystack, Flutterwave, Stripe. One active at a time.
- Per provider: public key, secret key (write-only — never returned, shown as `•••• last4`), webhook secret, mode (test/live), enabled methods, currency.
- "Send test event" button and a webhook URL to copy.
- Stored in the database, encrypted at rest; checkout reads it per request.
- Permission: `settings.manage`. Data: `[new] /admin/payment-providers`, `[new] /admin/payment-providers/{id}/verify`.

### 4.21 Errors — `/settings/errors` (also linked from Overview)
- Table: time, route, status, message, **the account that triggered it**.
- Search and filter by actor. Row expands to the stack trace.
- Permission: `errors.view`. Data: `[exists] /admin/errors`.

---

## 5. Shared UI system (why the old one felt complicated)

| Component | Replaces | Rule |
|---|---|---|
| `DataTable` | 12 hand-rolled tables | One component: search, sort, filter chips, pagination, bulk select, empty state. Every list page uses it. |
| `Drawer` | full-page forms | Edit in a side drawer; the list stays visible behind it. |
| `Field` / `Form` | ad-hoc forms | Label above, hint below, error under the field. No placeholder-as-label. |
| `Confirm` | `alert()` | Destructive actions name the object and the consequence. |
| `StatusPill` | colour literals | One mapping of state → tone, used everywhere. |
| `EmptyState` | blank panels | Says what would appear here and the action that creates it. |

Design rules:
- Tokens only — no hex in components. Dark surface, single amber accent, consistent with the storefront.
- Type scale: 12 / 13 / 15 / 20 / 28. One measure per density.
- Spacing on an 4px grid; panels 16px padding, 20px gap.
- **Mobile:** tables become card rows below 768px; primary action becomes a bottom-anchored button; navigation is a bottom bar with "More" drawer; every tap target ≥ 44px.
- **States:** every page defines loading (skeleton), empty, error and success. No page ships without an empty state.

---

## 6. Backend work required

| Need | Endpoint | Notes |
|---|---|---|
| Payment providers | `GET/POST /admin/payment-providers` | table with encrypted secrets, active flag |
| Provider verify | `POST /admin/payment-providers/{id}/verify` | test call, never returns the secret |
| Locale settings | `PATCH /admin/settings/locale` | currency + locale stored, read by storefront at request time |
| Shipping zones | `GET/POST /admin/shipping/zones` | replaces the hardcoded `6.5` per-group shipping |
| Tax rules | `GET/POST /admin/tax-rules` | replaces the single flat rate |
| Email templates | `GET/PATCH /admin/email/templates` | sender + template bodies |
| Inventory | `GET /admin/inventory`, `POST /admin/inventory/adjust` | writes `InventoryLog` |
| Order status | `POST /admin/order/status` | fulfil / ship / deliver / cancel, each appends to the order timeline |
| Reviews | `GET/PATCH /admin/reviews` | approve, hide, reply |
| Coupons | `GET/POST /admin/coupons` | optional phase 5 |

Existing endpoints are reused as they are. `/admin/order/refund` and `/admin/refunds` collapse into one behaviour.

---

## 7. Build order

| Phase | Delivers | Done when |
|---|---|---|
| 0 | Tag old console, empty the app, new shell: nav, layout, tokens, `DataTable`, `Drawer`, `Field`, `Confirm` | A blank console with working navigation and no dead links |
| 1 | Customers + customer detail (view-as, reset, block, plan) | All five actions work against the live API and appear in audit |
| 2 | Catalogue: list, editor, categories, brands, inventory | A product can be created, priced, stocked and found in the storefront |
| 3 | Content: pages list, page editor with preview, media | Editing a page changes the storefront on save |
| 4 | Commerce: orders with status actions, payments, refunds | An order moves through its states; attempts to over-refund are refused |
| 5 | Settings hub incl. payment providers, tax/shipping, email, switches | Changing currency/tax in the console changes the storefront and cart |
| 6 | Overview, errors, analytics, audit | Every page has real data and a defined empty state |
| 7 | Page-by-page verification at 390px, 768px, 1280px | Each page checked in the browser, not by status code |

Phases 0–1 replace the console first because Customers is the only area whose endpoints are already complete and tested.

---

## 8. Decisions needed before phase 0

1. **Payment providers** — Paystack, Flutterwave, Stripe, or all three selectable? This changes the provider screen and the checkout contract.
2. **Refund semantics** — record-only (states clearly that no money moved) or refuse until a provider is connected? The old console and the new endpoint currently disagree.
3. **Coupons** — in scope now, or a later phase? They do not exist anywhere yet.
4. **Deletion timing** — delete the old pages at the start of phase 0 (git tag keeps them) or keep them until each replacement is live?
