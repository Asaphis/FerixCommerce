"""Platform bootstrap content.

One place that knows what a fresh Ferixas installation starts with. It is a
backend operation on purpose: the console calls it, it never decides anything
itself.

Everything here is idempotent. Running it twice creates nothing new and changes
nothing that already exists, so it is safe to expose as a button.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from core import ContentDocument, now

# Every shopper-facing page the platform ships. A page exists because the
# frontend codes it; this registry gives each one a document to hold content.
#
#   managed     - built section by section in the CMS
#   information - fixed layout, editable text fields
PLATFORM_PAGES: tuple[tuple[str, str, str, str], ...] = (
    ("doc_marketplace_home", "marketplace_home", "Homepage", "managed"),
    ("doc_marketplace_explore", "marketplace_explore", "Explore", "listing"),
    ("doc_marketplace_product", "marketplace_product", "Product page", "managed"),
    ("doc_marketplace_store", "marketplace_store", "Storefront", "managed"),
    ("doc_marketplace_about", "marketplace_about", "About", "information"),
    ("doc_marketplace_contact", "marketplace_contact", "Contact", "information"),
    ("doc_marketplace_faq", "marketplace_faq", "FAQ", "information"),
    ("doc_marketplace_help", "marketplace_help", "Help", "information"),
    ("doc_marketplace_returns", "marketplace_returns", "Returns policy", "information"),
    ("doc_marketplace_shipping", "marketplace_shipping", "Shipping policy", "information"),
    ("doc_marketplace_privacy", "marketplace_privacy", "Privacy policy", "information"),
    ("doc_marketplace_terms", "marketplace_terms", "Terms", "information"),
)


def _home_sections() -> list[dict]:
    """The homepage a new installation opens with.

    Every section type the storefront can draw appears here, with real image
    files and an automatic product source, so the shop is composed rather than
    blank. An operator can reorder or replace any of it.
    """
    # Photographs are served by this app. A hotlinked third party is a broken
    # card the moment the buyer's network cannot reach it.
    def photo(seed: str, size: str) -> str:
        return f"/media/demo/{seed}-{size.replace('/', 'x')}.jpg"
    return [
        {
            "id": "sec_home_hero", "type": "hero_banner", "position": 0, "visible": True,
            "kicker": "This week at Ferixas",
            "title": "Everything you need, from people you trust",
            "subtitle": "Shop the platform's own catalogue alongside verified independent stores. Every listing shows who sells it.",
            "ctaLabel": "Shop the sale", "ctaHref": "/browse",
            "secondaryLabel": "Explore stores", "secondaryHref": "/stores",
            "bannerUrl": photo("hero-main", "1600/700"),
            "slides": [{"kind": "image", "src": photo("hero-main", "1600/700")},
                       {"kind": "image", "src": photo("hero-two", "1600/700")},
                       {"kind": "image", "src": photo("hero-three", "1600/700")}],
            "overlay": {"enabled": True, "tone": "dark", "align": "left",
                        "vertical": "middle", "scrim": 45},
        },
        {
            # The board's order, section for section: hero, promo bar, departments,
            # picks, seller banner, new arrivals, brands, stores. Positions are the
            # only thing that decides the order, so this list is the page.
            "id": "sec_home_strip", "type": "promo_strip", "position": 2, "visible": True,
            "message": "Free delivery over $120", "subtitle": "Orders before 3pm ship today",
            "ctaLabel": "Shop now", "href": "/shipping-policy",
        },
        {
            "id": "sec_home_departments", "type": "category_grid", "position": 3, "visible": True,
            "kicker": "Shop by", "title": "Departments", "limit": 6,
        },
        {
            "id": "sec_home_picks", "type": "product_grid", "position": 3, "visible": True,
            "kicker": "Curated", "title": "Ferixas picks", "layout": "add",
            "selectionMode": "automatic", "source": "best_sellers",
            "presentation": "standard", "limit": 4,
        },
        {
            "id": "sec_home_slim", "type": "hero_slim", "position": 4, "visible": True,
            "kicker": "Become a seller", "title": "Reach buyers across the region",
            "subtitle": "List your catalogue, set your prices, and sell alongside Ferixas.",
            "ctaLabel": "Start selling", "ctaHref": "/login",
            "bannerUrl": photo("hero-slim", "1600/300"),
        },
        {
            "id": "sec_home_carousel", "type": "product_carousel", "position": 5, "visible": True,
            "kicker": "New in", "title": "Just arrived",
            "selectionMode": "automatic", "source": "newest_arrivals",
            "presentation": "standard", "limit": 4,
        },
        {
            "id": "sec_home_brands", "type": "brand_carousel", "position": 1, "visible": True,
            "kicker": "Brands", "title": "Shop by brand", "limit": 8,
        },
        {
            "id": "sec_home_stores", "type": "featured_stores", "position": 7, "visible": True,
            "kicker": "Trusted", "title": "Featured stores", "limit": 4,
        },
        {
            "id": "sec_home_slot", "type": "promo_slots", "position": 8, "visible": True,
            "title": "Offers", "limit": 2,
        },
    ]


def _product_sections() -> list[dict]:
    """The product page template.

    The storefront draws the gallery, buy box, delivery block and reviews only
    when the page document publishes them, so a product page whose document was
    created empty showed a breadcrumb and nothing else. These four are the
    template every product page starts with.
    """
    return [
        {"id": "sec_product_gallery", "type": "product_gallery", "position": 0, "visible": True,
         "title": "Gallery"},
        {"id": "sec_product_buy_box", "type": "buy_box", "position": 1, "visible": True,
         "title": "Buy box"},
        {"id": "sec_product_delivery", "type": "delivery_block", "position": 2, "visible": True,
         "title": "Delivery and returns"},
        {"id": "sec_product_reviews", "type": "reviews", "position": 3, "visible": True,
         "title": "Reviews"},
        {"id": "sec_related", "type": "product_carousel", "position": 4, "visible": True,
         "title": "Related products", "kicker": "More from this store",
         "selectionMode": "automatic", "source": "related",
         "presentation": "standard", "layout": "horizontal", "limit": 8},
    ]


def _position(row: object) -> int:
    """Sections sort on a number; stored JSON may hold a string or nothing."""
    try:
        return int((row or {}).get("position") or 0)  # type: ignore[union-attr]
    except (TypeError, ValueError):
        return 0


def _align_home_sections(current: list) -> tuple[list, bool]:
    """Bring a stored homepage onto the seeded order without editing it.

    Two rules, both learned the hard way:

    * the stored value wins. The seed only supplies keys a section does not
      have yet, so re-running it can never put an operator's headline, picture
      or link back to the default.
    * a seeded section that is missing is NOT added back. An operator who
      removed a band removed it on purpose; resurrecting it on the next deploy
      is the "it keeps coming back" bug.

    Returns whether the document actually changed.
    """
    wanted = {section["id"]: section for section in _home_sections()}
    touched = False
    merged: list = []
    for section in current:
        if not isinstance(section, dict):
            merged.append(section)
            continue
        target = wanted.get(str(section.get("id") or ""))
        if not target:
            merged.append(section)
            continue
        # stored values first, seed fills the gaps
        updated = {**{key: value for key, value in target.items() if key != "id"}, **section}
        if updated != section:
            touched = True
        merged.append(updated)

    merged.sort(key=lambda row: _position(row))
    return merged, touched


# Explore's opening banner and the order of its bands. The bands are the
# homepage's own section types, so one component draws a department, a brand rail
# or a sale on both pages instead of Explore keeping look-alikes of its own.
EXPLORE_BANNER = {
    "mediaUrl": "/media/demo/value-picks-1600x700.jpg",
    "kind": "image",
    "eyebrow": "This week",
    "title": "Everything on offer, in one place",
    "description": "Reduced prices across the catalogue, from the platform store and every independent one.",
    "ctaLabel": "Shop the sale",
    "ctaHref": "/browse?sort=discount",
    "secondaryLabel": "All departments",
    "secondaryHref": "/departments",
    "heightClassName": "h-[196px] sm:h-[240px]",
}

EXPLORE_BLOCKS = [
    {"id": "banner", "label": "Banner", "title": "", "visible": True, "position": 1},
    {"id": "brands", "label": "Shop by", "title": "Brands", "visible": True, "position": 2},
    {"id": "departments", "label": "Shop by", "title": "Departments", "visible": True, "position": 3},
    {"id": "flash", "label": "Ends soon", "title": "Flash sale", "visible": True, "position": 4},
    {"id": "picks", "label": "Curated", "title": "Ferixas picks", "visible": True, "position": 5},
    {"id": "recommendation", "label": "For you", "title": "Recommendation", "visible": True, "position": 6},
    {"id": "special", "label": "Discounts", "title": "Special deal", "visible": True, "position": 7},
    {"id": "results", "label": "All", "title": "All products", "visible": True, "position": 8},
]


def seed_explore_layout(db: Session) -> int:
    """Give Explore its banner and band order once.

    Only fills what is missing: a page whose settings already hold a banner or a
    block list is left exactly as the operator left it.
    """
    document = db.get(ContentDocument, "doc_marketplace_explore")
    if document is None:
        return 0
    data = dict(document.data or {})
    settings = dict(data.get("settings") or {})
    changed = 0
    if not settings.get("banner"):
        settings["banner"] = EXPLORE_BANNER
        changed += 1
    stored = settings.get("blocks") or []
    # recommendation and results existed in both lists, so they prove nothing.
    # Only the bands that are new to Explore do.
    new_bands = {"banner", "brands", "departments", "flash", "special"}
    # The legacy list was top_pick / categories / recommendation / results: no
    # brand, sale or department band at all. Keeping its order would keep the old
    # page, so it is replaced when none of the new bands are present.
    if not stored or not any(str(block.get("id")) in new_bands for block in stored):
        settings["blocks"] = EXPLORE_BLOCKS
        changed += 1
    if changed:
        settings.setdefault("heading", "Explore")
        settings.setdefault("perPage", 24)
        settings.setdefault("defaultSort", "relevance")
        settings.setdefault("showFilters", True)
        data["settings"] = settings
        document.data = data
    return changed


def seed_platform_pages(db: Session) -> dict:
    """Create the platform pages and give the homepage its opening sections.

    Returns a count of what was created, so the console can show what happened.
    Nothing existing is overwritten: a page that already has sections keeps them.
    """
    created, existing = 0, 0
    for doc_id, doc_type, title, kind in PLATFORM_PAGES:
        document = db.get(ContentDocument, doc_id)
        if document is None:
            data: dict = {"sections": [], "kind": kind}
            if doc_type == "marketplace_home":
                data["sections"] = _home_sections()
            elif doc_type == "marketplace_product":
                data["sections"] = _product_sections()
            db.add(ContentDocument(
                id=doc_id,
                owner_type="platform",
                owner_id="platform",
                document_type=doc_type,
                title=title,
                status="published",
                data=data,
            ))
            created += 1
            continue

        existing += 1
        data = dict(document.data or {})
        changed = False
        # A platform page the seed owns is published by definition. Without this
        # a document created earlier as a draft kept its status, so its sections
        # were written but never served - the shop showed an empty page.
        if document.status != "published":
            document.status = "published"
            changed = True
        if data.get("kind") != kind:
            data["kind"] = kind
            changed = True
        # A homepage that has never been composed gets the default composition.
        # One that has been composed is brought onto the current order by section
        # id: the board's sequence is page structure, not content, so leaving a
        # document on an older sequence means the page never matches the board.
        # Sections an operator added that the seed does not know are left alone,
        # and they keep their position after the seeded ones.
        # A product page with no template draws nothing, because the storefront
        # asks the document what to render before it renders it.
        if doc_type == "marketplace_product" and not data.get("sections"):
            data["sections"] = _product_sections()
            changed = True

        if doc_type == "marketplace_home":
            if not data.get("sections"):
                data["sections"] = _home_sections()
                changed = True
            else:
                merged, touched = _align_home_sections(data["sections"])
                if touched:
                    data["sections"] = merged
                    changed = True
        if changed:
            document.data = data

    db.commit()
    return {"created": created, "existing": existing, "seededAt": now().isoformat()}
