"""Seed the extra trading stores.

Ferixas has one platform-owned store. A store directory with one row in it proves
nothing, and neither does a store page whose catalogue is the same twelve products
whatever store you open. This seeds four independent merchants with their own
listings so every store surface has real rows to resolve.

Everything here is demo content: invented merchant names, demo photographs, and
listings that exist so the directory and profile pages have something to render.
Follower counts and ratings are deliberately NOT seeded - they come from real
follow rows and real reviews, so a freshly seeded store shows the empty state
rather than a fabricated number.
"""

from sqlalchemy.orm import Session

from core import Catalog, now, put_row
from seed_demo import PHOTO, PHOTO_WIDE

# slug, name, tagline, about, location, since, verified, logo seed, cover seed
STORES = [
    (
        "northline-living",
        "Northline Living",
        "Furniture made for small flats",
        "Small-space furniture and linen, made to order in Lagos. Flat-pack where it "
        "helps, assembled where it does not.",
        "Lagos, NG",
        "2024",
        True,
        "sofa-interior",
        "home-refresh",
    ),
    (
        "atelier-botanica",
        "Atelier Botanica",
        "Cold-pressed skincare",
        "Cold-pressed serums and balms in small batches. No fragrance, no filler, "
        "nothing that needs a preservative to survive the shelf.",
        "Accra, GH",
        "2022",
        True,
        "cosmetics-bottles",
        "new-season",
    ),
    (
        "kite-and-co",
        "Kite & Co.",
        "Everyday clothing cut for heat",
        "Linen and cotton cut for hot, humid days. Every piece is washed before it "
        "ships so it arrives already at the size it will stay.",
        "Nairobi, KE",
        "2023",
        True,
        "clothing-rack",
        "hero-three",
    ),
    (
        "maison-verre",
        "Maison Verre",
        "Hand-blown glassware",
        "A two-person glass workshop. Everything is blown to order, so lead times "
        "run longer than a warehouse.",
        "Abidjan, CI",
        "2025",
        False,
        "market-produce",
        "value-picks",
    ),
]

# store slug -> (title, department, brand, price, compare_at, stock, photo seed)
LISTINGS = {
    "northline-living": [
        ("Linen Bedding Set - Queen", "home-living", "bosch", 129.00, 159.00, 20, "bedding"),
        ("Stoneware Pour-Over Set", "home-living", "philips", 49.00, 69.00, 40, "coffee"),
        ("AirFryer Compact 4.2L", "home-living", "philips", 139.00, 0.0, 18, "airfryer"),
    ],
    "atelier-botanica": [
        ("Cold-Pressed Face Serum 30ml", "beauty", "nivea", 32.00, 42.00, 90, "serum"),
        ("Night Repair Serum 20ml", "beauty", "nivea", 46.00, 0.0, 60, "serum"),
    ],
    "kite-and-co": [
        ("Everyday Heavy Cotton Tee", "fashion", "nike", 29.00, 39.00, 150, "tshirt"),
        ("Ultraboost Light - Sand", "sports", "adidas", 179.00, 210.00, 24, "sneaker"),
        ("Air Zoom Pegasus 41 - Clay", "sports", "nike", 135.00, 0.0, 30, "runningshoe"),
    ],
    "maison-verre": [
        ("Hand-Blown Coffee Carafe", "home-living", "philips", 64.00, 0.0, 12, "coffee"),
    ],
}


def _exists(db: Session, key: str) -> bool:
    return db.get(Catalog, key) is not None


def _slugify(title: str) -> str:
    return title.lower().replace(" ", "-").replace(",", "").replace("--", "-")


def seed_stores(db: Session) -> dict:
    """Idempotent: an already-seeded store or listing is left untouched."""
    created = {"stores": 0, "products": 0}

    for slug, name, tagline, about, location, since, verified, logo, cover in STORES:
        if _exists(db, f"merchant:{slug}"):
            continue
        put_row(db, "merchant", slug, {
            "id": slug, "slug": slug, "name": name,
            "tagline": tagline, "about": about, "location": location, "since": since,
            "verified": verified, "status": "active", "marketplaceEnabled": True,
            "logo": PHOTO.format(seed=logo),
            "image": PHOTO_WIDE.format(seed=cover),
        })
        created["stores"] += 1

    for store_slug, rows in LISTINGS.items():
        for index, (title, dept, brand, price, compare, stock, photo) in enumerate(rows):
            slug = _slugify(title)
            if _exists(db, f"product:{slug}"):
                continue
            put_row(db, "product", slug, {
                "id": f"prd_{store_slug.replace('-', '_')}_{index:02d}",
                "title": title, "slug": slug, "status": "approved", "reviewStatus": "approved",
                # A seller listing, not a platform one: both markers say so, which is
                # what puts it in this store's catalogue and keeps it out of Ferixas'.
                "origin": "seller", "owner_type": "seller",
                "merchantId": store_slug, "merchantSlug": store_slug,
                "merchantName": next((s[1] for s in STORES if s[0] == store_slug), store_slug),
                "department": dept, "category": dept, "brand": brand,
                "collections": [],
                "price": price, "compareAt": compare or None, "stock": stock, "lowStockAt": 5,
                "images": [PHOTO.format(seed=f"{photo}-{n}") for n in (1, 2, 3)],
                "channels": {"marketplace": True, "store": True},
                "description": f"{title}, sold and shipped by "
                               f"{next((s[1] for s in STORES if s[0] == store_slug), store_slug)}.",
                "bullets": [
                    f"Shipped by {next((s[1] for s in STORES if s[0] == store_slug), store_slug)}",
                    "One cart across every store on Ferixas",
                    "30-day returns",
                ],
                # No rating or review count: reviews are a separate table and this
                # listing has not been reviewed yet.
                "submittedAt": now().isoformat(),
            })
            created["products"] += 1

    return created
