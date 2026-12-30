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

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from core import (
    Catalog, FlashSale, FlashSaleItem, Order, User, active_sale_price,
    merchants, now, products, put_row, seller_products,
)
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
        ("Cordless Drill 18V", "home-living", "bosch", 89.00, 109.00, 26, "drill"),
        ("43-inch Smart Television", "electronics", "samsung", 329.00, 399.00, 9, "television"),
        ("Linen Pillowcase Pair", "home-living", "bosch", 34.00, 0.0, 55, "bedding"),
        ("Walnut Coffee Grinder", "home-living", "philips", 59.00, 0.0, 30, "coffee"),
    ],
    "atelier-botanica": [
        ("Cold-Pressed Face Serum 30ml", "beauty", "nivea", 32.00, 42.00, 90, "serum"),
        ("Night Repair Serum 20ml", "beauty", "nivea", 46.00, 0.0, 60, "serum"),
        ("Vitamin C Serum 30ml", "beauty", "nivea", 38.00, 48.00, 70, "serum"),
        ("Barrier Balm 50ml", "beauty", "nivea", 27.00, 0.0, 120, "serum"),
        ("Cleansing Milk 200ml", "beauty", "nivea", 22.00, 0.0, 140, "serum"),
    ],
    "kite-and-co": [
        ("Everyday Heavy Cotton Tee", "fashion", "nike", 29.00, 39.00, 150, "tshirt"),
        ("Ultraboost Light - Sand", "sports", "adidas", 179.00, 210.00, 24, "sneaker"),
        ("Air Zoom Pegasus 41 - Clay", "sports", "nike", 135.00, 0.0, 30, "runningshoe"),
        ("Linen Shirt - Bone", "fashion", "nike", 64.00, 79.00, 60, "tshirt"),
        ("Court Sneaker - White", "sports", "adidas", 119.00, 0.0, 40, "sneaker"),
        ("Trail Runner - Moss", "sports", "adidas", 149.00, 0.0, 22, "runningshoe"),
    ],
    "maison-verre": [
        ("Hand-Blown Coffee Carafe", "home-living", "philips", 64.00, 0.0, 12, "coffee"),
        ("Glass Tumbler Set of 4", "home-living", "philips", 48.00, 58.00, 20, "coffee"),
        ("Hand-Blown Bud Vase", "home-living", "philips", 36.00, 0.0, 16, "coffee"),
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


# ── store showcase ───────────────────────────────────────────────────────────
# The store page now draws three bands before its grid: the seller's picks, what
# is on sale, and best sellers. Two of those read from tables that are empty on a
# fresh database - nobody has pinned anything and nobody has ordered anything - so
# the bands would be invisible and the layout untestable.
#
# This fills them with demo rows so the design can be seen. It is build scaffolding:
# delete the rows before real sellers arrive, and the bands simply stay hidden
# until real pins and real orders exist.

SHOWCASE_BUYER = "seed_showcase"


def seed_store_showcase(db: Session) -> dict:
    """Pin a few picks per store and place demo orders so every band can render."""
    now = datetime.now(timezone.utc)

    buyer = db.get(User, SHOWCASE_BUYER)
    if not buyer:
        db.add(User(
            id=SHOWCASE_BUYER,
            name="Seed buyer (demo orders)",
            email="seed-showcase@ferixas.local",
            password_hash="not-a-login",
        ))
        db.flush()

    picks_written = 0
    orders_written = 0
    pins = {
        "ferixas-official": 3,
        "northline-living": 3,
        "atelier-botanica": 2,
        "kite-and-co": 3,
        "maison-verre": 0,   # a store with nothing pinned shows no picks band
    }

    for merchant in merchants(db):
        slug = merchant.get("slug") or ""
        if not slug:
            continue

        owned = seller_products(db, merchant["id"]) or [
            p for p in products(db) if str(p.get("merchantId") or "") == str(merchant["id"])
        ]

        # pins, in the seller's own order: dearest first is a plausible starting point
        want = pins.get(slug, 0)
        if want and not merchant.get("picks"):
            ordered = sorted(owned, key=lambda p: float(p.get("price") or 0), reverse=True)[:want]
            if ordered:
                merchant["picks"] = [p["id"] for p in ordered]
                put_row(db, "merchant", slug, merchant)
                picks_written += 1

        # Two sales owned by the seller: a flash sale at a deep cut and a special
        # deal at a shallow one, on different products. That is how the homepage
        # keeps its flash band and its deal band from showing the same things.
        free = [p for p in owned if not active_sale_price(db, p["id"])]
        for suffix, cut, label, window in (
            ("flash", 30, "Flash sale", 3),
            ("deal", 15, "Special deal", 7),
        ):
            sale_id = f"seed_sale_{slug}_{suffix}"
            if db.get(FlashSale, sale_id):
                continue
            picks_for_sale = free[:2]
            free = free[2:]
            if not picks_for_sale:
                continue
            db.add(FlashSale(
                id=sale_id,
                name=f"{merchant.get('name') or slug} {suffix}",
                headline=label,
                starts_at=datetime.now(timezone.utc) - timedelta(days=1),
                ends_at=datetime.now(timezone.utc) + timedelta(days=window),
                status="live",
                owner_type="merchant",
                owner_id=merchant["id"],
            ))
            for position, product in enumerate(picks_for_sale):
                base = float(product.get("price") or 0)
                db.add(FlashSaleItem(
                    id=f"{sale_id}_{position}",
                    sale_id=sale_id,
                    product_id=product["id"],
                    merchant_id=merchant["id"],
                    sale_price=round(base * (1 - cut / 100), 2),
                    discount_percent=cut,
                    label=label,
                    position=position,
                    featured=position == 0,
                    starts_at=datetime.now(timezone.utc) - timedelta(days=1),
                    ends_at=datetime.now(timezone.utc) + timedelta(days=window),
                ))

        if not owned:
            continue

        # demo orders: enough spread that best sellers has a real ranking
        for index, product in enumerate(owned[:3]):
            qty = 9 - (index * 3)          # 9, 6, 3 - a clear order, not a tie
            order_id = f"seed-{slug}-{index}"
            if db.get(Order, order_id):
                continue
            price = float(product.get("price") or 0)
            db.add(Order(
                id=order_id,
                user_id=SHOWCASE_BUYER,
                placed_at=now - timedelta(days=index * 3 + 1),
                data={
                    "number": f"FX-{slug[:3].upper()}{index}{qty}",
                    "channel": "marketplace",
                    "payment": "paid",
                    "fulfillment": "delivered",
                    "items": [{
                        "productId": product["id"],
                        "qty": qty,
                        "price": price,
                        "merchantId": merchant["id"],
                    }],
                    "total": round(price * qty, 2),
                    "seeded": True,
                },
            ))
            orders_written += 1

    db.flush()
    return {"picks": picks_written, "orders": orders_written}
