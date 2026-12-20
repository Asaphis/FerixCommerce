# UI Design Proposals

Static HTML mockups showing how selected Ferixas screens **could** look if the UI is reworked.
These are design proposals only — **no application code has been changed**, and nothing here is live.

Open any file directly in a browser. On GitHub, use **Open in new tab / raw file view** to render them.

| File | Surface | What it proposes |
|---|---|---|
| `marketplace-home.html` | Shopper | Void hero band with Ember CTA, department tiles, chamfered product cards, flash-sale band with countdown |
| `admin-dashboard.html` | Admin console | Dark sidebar, stat cards, recent-orders table, review queue with approve/reject actions, honest "payments not connected" notice |
| `merchant-dashboard.html` | Merchant Studio | Light sidebar, revenue/orders/followers stats, recent orders, stock alerts, "store design — soon" marker |

## Design language used

Drawn from the existing Ferixas tokens (`WebPhase/*/app/globals.css`, `SECTION_COLOR_PALETTES.md`):

- **Ember** `#F05A28` primary accent, **Void** `#102D43` dark bands, **Bone** `#F3F6FA` page background
- Rectangular cards with a **chamfer at one corner** (`border-radius: 4px 4px 4px 20px`), per `TODO.md`
- Short copy, one supporting line max, per `TODO.md`
- Honest states: unimplemented capabilities are labelled, never simulated

## Status

Proposals only. To turn any of these into real screens, each would be rebuilt as Next.js pages/components in `WebPhase/`, wired to the real API, with typecheck, production build, and backend regression tests passing before merging.
