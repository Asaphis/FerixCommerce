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

    Deliberately generic: a banner, a message strip, department tiles and a
    product row. Each one is a section the contract already knows how to render,
    so the storefront looks composed before anyone has configured anything.
    """
    return [
        {
            "id": "sec_home_hero",
            "type": "hero_banner",
            "position": 0,
            "visible": True,
            "kicker": "Welcome to Ferixas",
            "title": "Everything you need, from people you trust",
            "subtitle": "Shop the platform's own catalogue alongside verified independent stores.",
            "ctaLabel": "Shop the sale",
            "ctaHref": "/browse",
            "secondaryLabel": "Explore stores",
            "secondaryHref": "/stores",
            "overlay": {"enabled": True, "tone": "dark", "align": "left", "vertical": "middle", "scrim": 45},
        },
        {
            "id": "sec_home_strip",
            "type": "promo_strip",
            "position": 1,
            "visible": True,
            "message": "Free delivery on qualifying orders",
            "href": "/shipping-policy",
        },
        {
            "id": "sec_home_departments",
            "type": "category_grid",
            "position": 2,
            "visible": True,
            "kicker": "Shop by",
            "title": "Departments",
            "limit": 6,
        },
        {
            "id": "sec_home_products",
            "type": "product_grid",
            "position": 3,
            "visible": True,
            "kicker": "Curated",
            "title": "Ferixas picks",
            "source": "official",
            "presentation": "standard",
            "limit": 8,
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
