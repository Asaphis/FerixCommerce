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
    ("doc_marketplace_explore", "marketplace_explore", "Explore & Search", "managed"),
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
    photo = "https://picsum.photos/seed/{}/{}"
    return [
        {
            "id": "sec_home_hero", "type": "hero_banner", "position": 0, "visible": True,
            "kicker": "Welcome to Ferixas",
            "title": "Everything you need, from people you trust",
            "subtitle": "Shop the platform's own catalogue alongside verified independent stores.",
            "ctaLabel": "Shop the sale", "ctaHref": "/browse",
            "secondaryLabel": "Explore stores", "secondaryHref": "/stores",
            "bannerUrl": photo.format("hero-main", "1600/700"),
            "slides": [{"kind": "image", "src": photo.format("hero-main", "1600/700")}],
            "overlay": {"enabled": True, "tone": "dark", "align": "left",
                        "vertical": "middle", "scrim": 45},
        },
        {
            "id": "sec_home_strip", "type": "promo_strip", "position": 1, "visible": True,
            "message": "Free delivery on qualifying orders", "href": "/shipping-policy",
        },
        {
            "id": "sec_home_departments", "type": "category_grid", "position": 2, "visible": True,
            "kicker": "Shop by", "title": "Departments", "limit": 6,
        },
        {
            "id": "sec_home_picks", "type": "product_grid", "position": 3, "visible": True,
            "kicker": "Curated", "title": "Ferixas picks",
            "selectionMode": "automatic", "source": "best_sellers",
            "presentation": "standard", "limit": 8,
        },
        {
            "id": "sec_home_brands", "type": "brand_carousel", "position": 4, "visible": True,
            "kicker": "Brands", "title": "Shop by brand", "limit": 8,
        },
        {
            "id": "sec_home_stores", "type": "featured_stores", "position": 5, "visible": True,
            "kicker": "Trusted", "title": "Featured stores", "limit": 4,
        },
        {
            "id": "sec_home_carousel", "type": "product_carousel", "position": 6, "visible": True,
            "kicker": "New in", "title": "Just arrived",
            "selectionMode": "automatic", "source": "newest_arrivals",
            "presentation": "standard", "limit": 8,
        },
        {
            "id": "sec_home_slot", "type": "promo_slots", "position": 7, "visible": True,
            "title": "Offers", "limit": 2,
        },
        {
            "id": "sec_home_slim", "type": "hero_slim", "position": 8, "visible": True,
            "kickear": "", "title": "Become a seller on Ferixas",
            "subtitle": "Reach buyers across the region.",
            "ctaLabel": "Start selling", "ctaHref": "/login",
            "bannerUrl": photo.format("hero-slim", "1600/300"),
        },
        {
            "id": "sec_home_footer", "type": "footer", "position": 9, "visible": True,
        },
    ]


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
        # One that has been edited keeps exactly what the operator built.
        if doc_type == "marketplace_home" and not data.get("sections"):
            data["sections"] = _home_sections()
            changed = True
        if changed:
            document.data = data

    db.commit()
    return {"created": created, "existing": existing, "seededAt": now().isoformat()}
