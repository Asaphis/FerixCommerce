"""Demonstration catalogue so a fresh installation is not an empty shell.

Everything here is invented but shaped exactly like real records: departments,
brands, a platform-owned store, a handful of products with photographs, and the
sections that show them. The photographs are generated placeholders from a public
image service - real image files, not real products - so they can be replaced by
the operator later without touching any code.

Idempotent: running it twice creates nothing new.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from sqlalchemy import select

from brand_colour import NEUTRAL, palette_for_logo
from pathlib import Path as _Path
PUBLIC_ROOT = _Path(__file__).resolve().parents[1] / "WebPhase" / "marketplace" / "public"
from core import Catalog, now, put_row

PHOTO = "/media/demo/{seed}-900x900.jpg"
PHOTO_WIDE = "/media/demo/{seed}-1600x700.jpg"

DEPARTMENTS = [
    ("electronics", "Electronics", "phones-tablets"),
    ("home-living", "Home & Living", "sofa-interior"),
    ("fashion", "Fashion", "clothing-rack"),
    ("beauty", "Beauty & Care", "cosmetics-bottles"),
    ("sports", "Sports & Outdoor", "running-track"),
    ("groceries", "Groceries", "market-produce"),
]

BRANDS = [
    ("sony", "Sony"), ("samsung", "Samsung"), ("philips", "Philips"),
    ("nike", "Nike"), ("adidas", "Adidas"), ("lg", "LG"),
    ("nivea", "Nivea"), ("bosch", "Bosch"),
]

# (title, department, brand, price, compare_at, stock, seed)
PRODUCTS = [
    ("WH-1000XM5 Wireless Headphones", "electronics", "sony", 379.00, 429.00, 24, "headphones"),
    ("Galaxy Tab S9 11-inch", "electronics", "samsung", 649.00, 699.00, 12, "tablet"),
    ("AirFryer XXL 7.2L", "home-living", "philips", 219.00, 259.00, 30, "airfryer"),
    ("Linen Bedding Set — King", "home-living", "bosch", 149.00, 0.0, 18, "bedding"),
    ("Air Zoom Pegasus 41", "sports", "nike", 139.00, 165.00, 40, "runningshoe"),
    ("Ultraboost Light", "sports", "adidas", 189.00, 220.00, 22, "sneaker"),
    ("OLED evo C4 55-inch", "electronics", "lg", 1299.00, 1499.00, 6, "television"),
    ("Hydrating Face Serum 30ml", "beauty", "nivea", 29.00, 35.00, 80, "serum"),
    ("Cordless Drill 18V", "home-living", "bosch", 129.00, 149.00, 15, "drill"),
    ("Everyday Cotton Tee", "fashion", "nike", 34.00, 0.0, 120, "tshirt"),
    ("Smart Watch Series 9", "electronics", "samsung", 429.00, 479.00, 20, "smartwatch"),
    ("Ceramic Pour-Over Set", "home-living", "philips", 59.00, 69.00, 35, "coffee"),
]

STORE_ID = "ferixas-official"

# A collection is a curated edit that spans departments. The slugs here are the
# same ones the products below carry, so the counts on the collections page are
# derived from real membership rather than typed in.
COLLECTIONS = [
    ("new-season", "New season", "The pieces that just landed across every department.", "new-season"),
    ("under-100", "Under $100", "Useful things that cost less than a hundred.", "value-picks"),
    ("home-refresh", "Home refresh", "Small upgrades that change how a room feels.", "home-refresh"),
    ("tech-desk", "Tech desk", "Screens, sound and the kit that sits beside them.", "tech-desk"),
]

# product slug fragment -> collections it belongs to
PRODUCT_COLLECTIONS = {
    "wh-1000xm5": ("new-season", "tech-desk"),
    "galaxy-tab": ("tech-desk",),
    "airfryer": ("home-refresh",),
    "linen-bedding": ("new-season", "home-refresh"),
    "air-zoom": ("new-season",),
    "ultraboost": ("new-season",),
    "oled-evo": ("tech-desk",),
    "hydrating-face": ("under-100",),
    "cordless-drill": ("home-refresh",),
    "everyday-cotton": ("under-100", "new-season"),
    "smart-watch": ("tech-desk",),
    "ceramic-pour": ("under-100", "home-refresh"),
}


def _exists(db: Session, key: str) -> bool:
    return db.get(Catalog, key) is not None


def seed_demo_catalogue(db: Session) -> dict:
    created = {"departments": 0, "brands": 0, "products": 0, "store": 0, "collections": 0}

    if not _exists(db, f"merchant:{STORE_ID}"):
        put_row(db, "merchant", STORE_ID, {
            "id": STORE_ID, "slug": STORE_ID, "name": "Ferixas",
            "tagline": "The platform's own catalogue", "location": "Lagos",
            "verified": True, "status": "active", "marketplaceEnabled": True,
            "about": "Products sold and shipped by Ferixas.", "since": "2024",
            "logo": PHOTO.format(seed="ferixas-logo"),
            "image": PHOTO_WIDE.format(seed="ferixas-store"),
        })
        created["store"] = 1

    for slug, name, photo_seed in DEPARTMENTS:
        if _exists(db, f"category:{slug}"):
            continue
        put_row(db, "category", slug, {
            "id": slug, "name": name, "title": name, "slug": slug, "status": "active",
            "image": PHOTO.format(seed=photo_seed), "description": f"Shop {name.lower()}",
        })
        created["departments"] += 1

    for slug, name in BRANDS:
        if _exists(db, f"brand:{slug}"):
            continue
        # A brand's card colour is read out of its own logo, so a seeded brand
        # arrives already coloured. Without a logo it stays neutral rather than
        # inventing a colour, and the card falls back to the initial.
        record = {"id": slug, "name": name, "title": name, "slug": slug, "status": "active"}
        logo = f"/media/brands/{slug}.png"
        palette = palette_for_logo(logo, [PUBLIC_ROOT]) if PUBLIC_ROOT else None
        if palette:
            record.update({"logo": logo, **palette})
        else:
            record.update({"logo": "", "brandColor": NEUTRAL, "brandCard": NEUTRAL,
                           "brandInk": "#FFFFFF", "brandPlate": False})
        put_row(db, "brand", slug, record)
        created["brands"] += 1

    for slug, name, blurb, photo_seed in COLLECTIONS:
        if _exists(db, f"collection:{slug}"):
            continue
        put_row(db, "collection", slug, {
            "id": slug, "name": name, "title": name, "slug": slug, "status": "active",
            "visible": True, "blurb": blurb, "description": blurb,
            "image": PHOTO_WIDE.format(seed=photo_seed),
        })
        created["collections"] += 1

    for index, (title, dept, brand, price, compare, stock, photo) in enumerate(PRODUCTS):
        slug = title.lower().replace(" ", "-").replace("—", "").replace("--", "-")
        if _exists(db, f"product:{slug}"):
            continue
        put_row(db, "product", slug, {
                "id": f"prd_demo_{index:02d}",
                "title": title, "slug": slug, "status": "approved", "reviewStatus": "approved",
                "origin": "platform", "owner_type": "platform", "merchantId": STORE_ID,
                "merchantName": "Ferixas", "merchantSlug": STORE_ID,
                "department": dept, "category": dept, "brand": brand,
                "collections": list(next((tags for key, tags in PRODUCT_COLLECTIONS.items() if key in slug), ())),
                "price": price, "compareAt": compare or None,
                "cost": None, "stock": stock, "lowStockAt": 5,
                "images": [PHOTO.format(seed=f"{photo}-{n}") for n in (1, 2, 3)],
                "channels": {"marketplace": True, "store": True},
                "description": f"{title} — sold and shipped by Ferixas.",
                "bullets": [
                    f"{title} from {dict((b[0], b[1]) for b in BRANDS).get(brand, brand)}",
                    f"Ships from {dept.replace('-', ' ')} stock in 2-5 working days",
                    "30-day returns, one cart across every store",
                ],
                "rating": 4.5, "reviewCount": 12 + index,
                "submittedAt": now().isoformat(),
        })
        created["products"] += 1

    # A shop seeded before collections existed has products but no membership.
    # Converge those rows instead of leaving every edit empty, and leave rows
    # that already carry the right tags untouched.
    for row in db.scalars(select(Catalog).where(Catalog.kind == "product")).all():
        data = row.data or {}
        slug = str(data.get("slug") or row.id.split(":", 1)[-1])
        wanted = next((tags for key, tags in PRODUCT_COLLECTIONS.items() if key in slug), None)
        if not wanted:
            continue
        patch: dict = {}
        if sorted(data.get("collections") or []) != sorted(wanted):
            patch["collections"] = list(wanted)
        if not data.get("bullets"):
            brand_name = dict((b[0], b[1]) for b in BRANDS).get(str(data.get("brand") or ""), data.get("brand"))
            patch["bullets"] = [
                f"{data.get('title') or slug} from {brand_name}",
                f"Ships from {str(data.get('department') or 'stock').replace('-', ' ')} in 2-5 working days",
                "30-day returns, one cart across every store",
            ]
        if patch:
            put_row(db, "product", slug, {**data, **patch})
            created["backfilled"] = created.get("backfilled", 0) + 1

    db.commit()
    return created
