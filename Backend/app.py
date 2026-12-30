"""Ferixas commerce API.

One backend serves three surfaces:

* the shopper marketplace      (/catalog, /auth, /cart, /account, /checkout)
* the seller workspace         (/merchant/*)
* the platform console         (/admin/*) — including the marketplace CMS

Neon PostgreSQL is the source of truth. Cloudinary and Resend are optional
adapters enabled by environment variables.
"""
from __future__ import annotations

import json
import os
import secrets
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from starlette.exceptions import HTTPException as StarletteHTTPException

from core import (
    merchant_best_sellers, merchant_on_sale, merchant_picks, merchant_sales,
    Address, Cart, Catalog, ContentDocument, FlashSale, FlashSaleItem, commerce_policy, SectionPlacement,
    Order, Review, SESSION_DAYS, SessionLocal, SessionToken, User, Wishlist,
    ErrorLog, Impersonation, feature_state, impersonation_for, new_id,
    cart_for as _cart_for, cart_payload, categories as category_rows, brands as brand_rows,
    collections as collection_rows, decorate, find_merchant, find_product, get_user,
    hash_password, iso, line_key, merchants as merchant_rows, now, product_rows,
    public_product_fields, public_products, public_review_data, public_user, put_row,
    aware, merchant_catalogue, record_merchant_follow_activity, require_user, sale_status, store_card,
    is_seller_product, marketplace_product_available, paid_marketplace_product_units,
    verify_password, Base, engine, banners as banner_rows, MEDIA_ROOT, UPLOAD_ROOT, sync_pending_media,
    merchant_follower_count, is_public_store, public_taxonomy, visible_published_sections,
    is_assignable_product_section, schema_ready, CMS_PRODUCT_SOURCES,
)
from cms_sections import (apply_placement_overrides, feed_rule, is_manual_product_section,
                          is_product_section, moment_of, placement_is_live, section_is_live,
                          selection_mode_of, selector_of, source_of)

from routers import admin as admin_router
from routers import merchant as merchant_router
from notifications import order_confirmation, welcome

# ── Request models ─────────────────────────────────────────────────────────

class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class CartItemIn(BaseModel):
    productId: str
    variant: Optional[str] = None
    qty: int = Field(default=1, ge=1, le=99)
    cartId: Optional[str] = None
    documentId: Optional[str] = None
    sectionId: Optional[str] = None
    expectedPrice: Optional[float] = Field(default=None, ge=0)


class CartQtyIn(BaseModel):
    key: str
    qty: int = Field(ge=0, le=99)
    cartId: Optional[str] = None


class CartKeyIn(BaseModel):
    key: str
    cartId: Optional[str] = None


class AddressIn(BaseModel):
    id: Optional[str] = None
    label: str = "Home"
    name: str
    phone: str = ""
    line1: str
    line2: Optional[str] = None
    city: str
    region: str = ""
    postcode: str = ""
    country: str
    isDefault: bool = False


class AddressPatchIn(BaseModel):
    id: str
    label: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    line1: Optional[str] = None
    line2: Optional[str] = None
    city: Optional[str] = None
    region: Optional[str] = None
    postcode: Optional[str] = None
    country: Optional[str] = None
    isDefault: Optional[bool] = None


class IdIn(BaseModel):
    id: str


class ProductIn(BaseModel):
    productId: str


class ReorderIn(BaseModel):
    orderId: str
    cartId: Optional[str] = None


class SettingsIn(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    language: Optional[str] = None
    currency: Optional[str] = None
    marketingEmails: Optional[bool] = None
    orderEmails: Optional[bool] = None
    smsUpdates: Optional[bool] = None
    profilePublic: Optional[bool] = None


class ReviewIn(BaseModel):
    productId: str
    rating: int = Field(ge=1, le=5)
    title: str = ""
    body: str = ""


class ReviewPatchIn(BaseModel):
    id: str
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    title: Optional[str] = None
    body: Optional[str] = None


class CheckoutIn(BaseModel):
    # addressId is a saved address, which only a signed-in shopper has. A guest sends the
    # address inline instead, and an email so the order can be confirmed.
    addressId: str = ""
    shippingMethod: str = "standard"
    paymentMethod: str = "card"
    note: Optional[str] = None
    cartId: Optional[str] = None
    email: Optional[str] = None
    name: Optional[str] = None
    phone: Optional[str] = None
    line1: Optional[str] = None
    line2: Optional[str] = None
    city: Optional[str] = None
    region: Optional[str] = None
    postcode: Optional[str] = None
    country: Optional[str] = None


# ── App ────────────────────────────────────────────────────────────────────

class CompatibleMediaFiles(StaticFiles):
    """Serve bundled /media assets and legacy local upload URLs together."""

    def __init__(self, directory: str, upload_directory: str):
        super().__init__(directory=directory)
        self.upload_fallback = StaticFiles(directory=upload_directory)

    async def get_response(self, path: str, scope):
        if "/" not in path.strip("/"):
            try:
                return await super().get_response(path, scope)
            except (HTTPException, StarletteHTTPException) as exc:
                if exc.status_code != 404:
                    raise
                return await self.upload_fallback.get_response(path, scope)
        return await super().get_response(path, scope)


from contextlib import asynccontextmanager


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Prepare the schema before the first request is served.

    This is the modern equivalent of the startup event below, and it is the one
    FastAPI guarantees to run. The event handler is kept as well because running
    both is harmless - create_all and migrate are each idempotent.

    Schema only. This service never writes starter content: a fresh database
    comes up empty and is populated through the admin console, the seller
    workspace or a shopper's own actions.
    """
    Base.metadata.create_all(engine)
    from core import migrate

    migrate()
    print("[ferixas] startup: tables ready, migrations applied")
    _bootstrap_if_asked()
    yield


def _bootstrap_if_asked() -> None:
    """Repopulate an empty database when the environment asks for it.

    A preview host that discards its disk comes back with a working schema and
    nothing in it. Without this the site is a shell until somebody remembers the
    shell command, so the same content has to be re-entered by hand.

    Off by default: production content is not seeded by starting a service. The
    preview environment sets FERIXAS_AUTO_SEED=1, and even then it only ever
    acts on a database that contains no catalog rows at all.
    """
    if os.getenv("FERIXAS_AUTO_SEED", "").strip() not in {"1", "true", "yes"}:
        return
    with SessionLocal() as db:
        if db.query(Catalog).first() is not None:
            return
        from seed import seed_explore_layout, seed_platform_pages
        from seed_demo import seed_demo_catalogue
        from seed_stores import seed_store_showcase, seed_stores

        pages = seed_platform_pages(db)
        pages["explore"] = seed_explore_layout(db)
        db.commit()
        demo = seed_demo_catalogue(db)
        db.commit()
        shops = seed_stores(db)
        db.commit()
        showcase = seed_store_showcase(db)
        db.commit()
        print(f"[ferixas] bootstrap: pages={pages['created']} demo={demo} shops={shops} showcase={showcase}")


app = FastAPI(title="Ferixas Commerce API", version="3.0.0", lifespan=lifespan)
app.mount("/media", CompatibleMediaFiles(str(MEDIA_ROOT), str(UPLOAD_ROOT)), name="media")
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_ROOT)), name="uploads")
# Credentials travel in a header, never a cookie, so a wildcard origin only
# exposed public reads. It is an explicit list anyway: the day a cookie is
# added, this must already be safe. CORS_ORIGINS="*" restores the old
# behaviour deliberately rather than by default.
DEFAULT_CORS_ORIGINS = ",".join((
    "https://shop.ferixas.com", "https://ferixas.com", "https://www.ferixas.com",
    "http://localhost:3000", "http://127.0.0.1:3000",
    # the console is its own app and runs beside the storefront in development
    "http://localhost:3001", "http://127.0.0.1:3001",
))
CORS_ORIGINS = [origin.strip() for origin in
                os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",") if origin.strip()]
# A preview host gets a new hostname every time it restarts, so a fixed origin
# list goes stale and the console silently loses the API. A pattern is the only
# thing that survives that; it is opt-in, and production deployments should keep
# naming their origins explicitly.
CORS_ORIGIN_REGEX = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After", "X-RateLimit-Limit"],
)


@app.middleware("http")
async def harden_and_throttle(request: Request, call_next):
    """Security headers on every response, and a ceiling on abusable routes."""
    from fastapi.responses import JSONResponse

    from ratelimit import bucket_for, check, client_key, disabled

    bucket = bucket_for(request.method, request.url.path)
    if bucket and not disabled():
        allowed, retry_after, limit = check(bucket, client_key(request))
        if not allowed:
            return JSONResponse(
                {"detail": "Too many requests. Wait a moment and try again."},
                status_code=429,
                headers={"Retry-After": str(retry_after),
                         "X-RateLimit-Limit": str(limit),
                         "X-Content-Type-Options": "nosniff",
                         "X-Frame-Options": "DENY",
                         "Referrer-Policy": "strict-origin-when-cross-origin"},
            )
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    if os.getenv("FERIXAS_ENV", "").strip().lower() in {"production", "prod"}:
        response.headers.setdefault("Strict-Transport-Security",
                                    "max-age=31536000; includeSubDomains")
    return response


@app.middleware("http")
async def support_safety(request: Request, call_next):
    """Two things that must hold for every request, not per route.

    1. A view-as-user session is read-only. Refusing writes here means a new
       route cannot forget to check, which is the usual way this leaks.
    2. An unhandled error is written to the error log with whoever was signed
       in, so an operator can see which account triggered it.
    """
    from fastapi.responses import JSONResponse

    token = request.headers.get("X-Ferix-Session") or request.query_params.get("session")
    if request.method in {"POST", "PATCH", "PUT", "DELETE"} and token and not token.startswith("a_"):
        try:
            with SessionLocal() as db:
                viewing = impersonation_for(db, token)
        except Exception:
            viewing = None
        if viewing is not None and not request.url.path.startswith("/auth/"):
            return JSONResponse(
                {"detail": "You are viewing as this customer. That session is read-only."},
                status_code=403,
            )

    try:
        return await call_next(request)
    except Exception as exc:
        _record_error(request, exc, token)
        raise


def _record_error(request: Request, exc: Exception, token: Optional[str]) -> None:
    """Best effort: a failure to log must never replace the original error."""
    import traceback
    try:
        with SessionLocal() as db:
            actor_type, actor_email = "anonymous", ""
            try:
                if token:
                    if token.startswith("a_"):
                        from core import staff_from_token
                        staff = staff_from_token(db, token, "admin")
                        if staff:
                            actor_type, actor_email = "staff", staff.email
                    else:
                        user = get_user(db, token)
                        if user:
                            actor_type, actor_email = "user", user.email
            except Exception:
                pass
            db.add(ErrorLog(id=new_id("err"), route=request.url.path, method=request.method,
                            status=500, message=f"{type(exc).__name__}: {exc}"[:500],
                            trace="".join(traceback.format_exception(type(exc), exc, exc.__traceback__))[:4000],
                            actor_type=actor_type, actor_id=actor_email, actor_email=actor_email,
                            request_path=str(request.url)))
            db.commit()
    except Exception:
        pass


@app.middleware("http")
async def carry_frontend_credentials(request: Request, call_next):
    """Accept the credential transport every Ferixas frontend uses.

    Reads carry the session in query parameters; writes carry it in the JSON
    body. Both are normalised into the header the route handlers read, so the
    same handlers work behind a plain proxy that drops custom headers.
    """
    session = request.query_params.get("session")
    cart_id = request.query_params.get("cartId")
    if request.method in {"POST", "PATCH", "PUT", "DELETE"}:
        raw = await request.body()
        if raw:
            try:
                payload = json.loads(raw)
            except (TypeError, ValueError):
                payload = {}
            if isinstance(payload, dict):
                session = payload.get("session") or session
                cart_id = payload.get("cartId") or cart_id

        async def receive():
            return {"type": "http.request", "body": raw, "more_body": False}

        request._receive = receive
    headers = list(request.scope["headers"])
    if session:
        headers.append((b"x-ferix-session", str(session).encode()))
    if cart_id:
        headers.append((b"x-ferix-cart", str(cart_id).encode()))
    request.scope["headers"] = headers
    return await call_next(request)


@app.on_event("startup")
def startup():
    print("[ferixas] startup event fired")
    Base.metadata.create_all(engine)
    # create_all creates missing TABLES and never alters an existing one, so a
    # database provisioned before a column was added would break the moment that
    # column is queried. startup used to call create_all alone and never reached
    # the migration that lives in core, which is why this is called here now.
    from core import migrate

    migrate()
    with SessionLocal() as db:
        # Upload synchronisation is an existing-media storage operation, not
        # catalogue bootstrap. Never create or rewrite catalogue/CMS rows here.
        sync_pending_media(db)


# ── Service ────────────────────────────────────────────────────────────────

@app.get("/")
def info():
    with SessionLocal() as db:
        return {
            "service": "ferixas-commerce-api", "version": "3.0.0", "database": "connected",
            "products": len(product_rows(db)), "merchants": len(merchant_rows(db)),
            "categories": len(category_rows(db)), "collections": len(collection_rows(db)),
            "surfaces": ["marketplace", "merchant", "admin"], "status": "ready",
        }


@app.get("/health")
def health():
    with SessionLocal() as db:
        db.execute(select(Catalog.key).limit(1))
        from core import StaffUser, ENVIRONMENT, PRODUCTION_ENVIRONMENTS, SCHEMA_VERSION
        if ENVIRONMENT in PRODUCTION_ENVIRONMENTS and not db.scalar(select(StaffUser.id).limit(1)):
            raise HTTPException(503, "Privileged bootstrap is required before the service is ready")
        return {
            # Reported from the constant the migrator writes, never a literal: a
            # health check that disagrees with the schema is worse than none,
            # because monitoring trusts it.
            "ok": True, "database": "ok", "schemaVersion": SCHEMA_VERSION,
            "storage": "cloudinary-configured" if os.getenv("CLOUDINARY_URL") else "local-mvp",
            "mail": "resend-configured" if os.getenv("RESEND_API_KEY") else "pending-configuration",
            "payments": "configured" if os.getenv("PAYMENT_PROVIDER_KEY") else "pending-configuration",
        }


# ── Catalogue (shoppers) ───────────────────────────────────────────────────

@app.get("/catalog/categories")
def categories():
    with SessionLocal() as db:
        rows = [p for p in product_rows(db) if marketplace_product_available(db, p)]
        return {"categories": sorted(
            [{**c, "count": sum(p.get("category") == c.get("slug") for p in rows)}
             for c in category_rows(db) if c.get("visible", True)],
            key=lambda c: c.get("position", 0))}


@app.get("/catalog/brands")
def brands():
    """Public brand directory: only visible brands, in editorial order."""
    with SessionLocal() as db:
        rows = [b for b in brand_rows(db) if b.get("visible", True)]
        rows.sort(key=lambda b: (int(b.get("position", 0)), str(b.get("name", "")).lower()))
        return {"brands": rows}



def brand_facets(catalogue: list) -> list:
    """Every brand present in the catalogue, with how many products it holds."""
    names = {}
    counts = {}
    for product in catalogue:
        slug = brand_of(product)
        if not slug:
            continue
        counts[slug] = counts.get(slug, 0) + 1
        names.setdefault(slug, product.get("brandName") or product.get("merchantName") or slug)
    return [
        {"slug": slug, "name": names.get(slug, slug), "count": counts[slug]}
        for slug in sorted(counts, key=lambda s: (-counts[s], s))
    ]


def spec_facets(catalogue: list) -> list:
    """Specifications a shopper can filter on, taken from the product variants."""
    index = {}
    for product in catalogue:
        for name, value in specs_of(product):
            index.setdefault(name, {}).setdefault(value, 0)
            index[name][value] += 1
    return [
        {"name": name,
         "values": [{"value": value, "count": count} for value, count in sorted(values.items())]}
        for name, values in sorted(index.items())
    ]


PRICE_BANDS = [
    {"id": "under-50", "label": "Under 50", "min": None, "max": 50.0},
    {"id": "50-150", "label": "50 - 150", "min": 50.0, "max": 150.0},
    {"id": "150-400", "label": "150 - 400", "min": 150.0, "max": 400.0},
    {"id": "400-plus", "label": "400 and up", "min": 400.0, "max": None},
]


def as_list(value):
    """One value or many, as a clean list. Repeatable filters arrive as a list."""
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value.strip() else []
    return [item for item in value if item]


def brand_of(product: dict) -> str:
    """The brand a product belongs to.

    Products may carry an explicit brand once the catalogue sets one; where they
    do not, the seller is the brand, which is exactly how the storefront already
    presents them. This is why a brand filter works today without a migration.
    """
    return str(
        product.get("brandSlug")
        or product.get("brandId")
        or product.get("brand")
        or product.get("merchantSlug")
        or product.get("merchantId")
        or ""
    )


def specs_of(product: dict) -> list:
    """Filterable attributes a product already carries: its variant values."""
    pairs = []
    for variant in product.get("variants") or []:
        name = (variant or {}).get("name")
        for value in (variant or {}).get("values") or []:
            if name and value:
                pairs.append((str(name), str(value)))
    return pairs


@app.get("/flash-sales")
def flash_sales_live():
    """The sale that is running now, with its products as the storefront shows them.

    One sale at a time is deliberate: two countdowns on one page cancel each
    other out. If several are live, the one ending soonest wins - it is the one
    the shopper can still act on.
    """
    with SessionLocal() as db:
        running = [s for s in db.scalars(select(FlashSale)).all() if sale_status(s) == "live"]
        if not running:
            return {"sale": None}
        sale = sorted(running, key=lambda s: aware(s.ends_at))[0]
        items = db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()
        rows = []
        for item in sorted(items, key=lambda i: (i.position or 0, i.id)):
            if item.quantity_limit and item.sold_quantity >= item.quantity_limit:
                continue
            # A product can drop out of the sale before the sale itself ends.
            if item.starts_at and aware(item.starts_at) > now():
                continue
            if item.ends_at and aware(item.ends_at) < now():
                continue
            product = find_product(db, item.product_id)
            if not product or not marketplace_product_available(db, product):
                continue
            list_price = float(product.get("price") or 0)
            percent = item.discount_percent or (round((1 - item.sale_price / list_price) * 100) if list_price else 0)
            rows.append({
                "itemId": item.id, "productId": item.product_id,
                "title": product.get("title", ""), "slug": product.get("slug", ""),
                "image": product.get("image", ""),
                "label": item.label or "",
                "listPrice": list_price,
                "salePrice": item.sale_price or list_price,
                "discountPercent": percent,
                "endsAt": iso(item.ends_at) if item.ends_at else iso(sale.ends_at),
                "stockLeft": max(0, (item.quantity_limit or 0) - (item.sold_quantity or 0)) if item.quantity_limit else None,
                "featured": bool(item.featured),
            })
        return {
            "sale": {
                "id": sale.id, "name": sale.name, "headline": sale.headline,
                "startsAt": iso(sale.starts_at), "endsAt": iso(sale.ends_at),
            },
            "items": rows,
        }


@app.get("/catalog/products")
def products(search: Optional[str] = None,
             category: Optional[list[str]] = Query(None),
             brand: Optional[list[str]] = Query(None),
             collection: Optional[str] = None,
             store: Optional[list[str]] = Query(None),
             spec: Optional[list[str]] = Query(None),
             minPrice: Optional[float] = None, maxPrice: Optional[float] = None,
             rating: Optional[float] = None, inStock: Optional[bool] = None, onSale: Optional[bool] = None,
             sort: str = "relevance", page: int = 1, perPage: int = 24):
    with SessionLocal() as db:
        # Only what has been approved belongs in the shop. A seller's listing sits in this table
        # while it is being reviewed, and a draft was reaching the public catalogue and its counts.
        # STRICT FILTER: Only approved products appear in public catalogs
        catalogue = decorate(db, [
            row for row in product_rows(db)
            if marketplace_product_available(db, row)
        ])
        public_by_id = {item["id"]: item for item in public_products(db, catalogue)}
        paid_units = paid_marketplace_product_units(db, days=30)
        items = list(catalogue)
        q = (search or "").lower()
        if q:
            items = [p for p in items if q in json.dumps(public_product_fields(p)).lower()]
        chosen_categories = as_list(category)
        if chosen_categories:
            items = [p for p in items if p.get("category") in chosen_categories]
        chosen_brands = as_list(brand)
        if chosen_brands:
            items = [p for p in items if brand_of(p) in chosen_brands]
        if collection:
            items = [p for p in items if collection in (p.get("collections") or [])]
        chosen_stores = as_list(store)
        if chosen_stores:
            items = [p for p in items if p.get("merchantSlug") in chosen_stores
                     or p.get("merchantId") in chosen_stores]
        wanted_specs = []
        for raw in as_list(spec):
            if ":" in raw:
                name, value = raw.split(":", 1)
                wanted_specs.append((name.strip(), value.strip()))
        if wanted_specs:
            items = [p for p in items if all(pair in specs_of(p) for pair in wanted_specs)]
        if minPrice is not None:
            items = [p for p in items if p["price"] >= minPrice]
        if maxPrice is not None:
            items = [p for p in items if p["price"] <= maxPrice]
        if rating is not None:
            items = [p for p in items if (public_by_id.get(p["id"], {}).get("rating") or 0) >= rating]
        if inStock:
            items = [p for p in items if p["stock"] > 0]
        if onSale:
            items = [p for p in items if p.get("compareAt") or p.get("promotion")]
        if sort == "price-asc":
            items.sort(key=lambda p: p["price"])
        elif sort == "price-desc":
            items.sort(key=lambda p: -p["price"])
        elif sort == "new":
            items.sort(key=lambda p: p.get("createdAt", ""), reverse=True)
        elif sort == "best":
            items.sort(key=lambda p: -paid_units.get(p["id"], 0))
        else:
            items.sort(key=lambda p: -((public_by_id.get(p["id"], {}).get("rating") or 0) * 100
                                       + public_by_id.get(p["id"], {}).get("reviewCount", 0) / 10
                                       + paid_units.get(p["id"], 0) / 10))
        total = len(items)
        per_page = max(1, min(60, perPage))
        start = (page - 1) * per_page
        return {
            "items": [public_by_id[p["id"]] for p in items[start:start + per_page]], "total": total, "page": page,
            "perPage": per_page, "pages": max(1, (total + per_page - 1) // per_page),
            "facets": {
                "categories": [
                    {"slug": c["slug"], "name": c.get("name", c["slug"]),
                     "count": sum(1 for p in catalogue if p.get("category") == c["slug"])}
                    for c in sorted(category_rows(db), key=lambda c: c.get("position", 0))
                ],
                "stores": [
                    {"slug": m["slug"], "name": m.get("name", m["slug"]),
                     "count": sum(1 for p in catalogue if p.get("merchantId") == m["id"])}
                    for m in sorted(merchant_rows(db), key=lambda m: m.get("name", ""))
                ],
                "brands": brand_facets(catalogue),
                "priceBuckets": [
                    {"id": band["id"], "label": band["label"],
                     "count": sum(1 for p in catalogue
                                  if (band["min"] is None or p.get("price", 0) >= band["min"])
                                  and (band["max"] is None or p.get("price", 0) <= band["max"]))}
                    for band in PRICE_BANDS
                ],
                "specs": spec_facets(catalogue),
            },
        }


@app.get("/catalog/product")
def product(slug: str, document_id: Optional[str] = None, section_id: Optional[str] = None):
    with SessionLocal() as db:
        found = find_product(db, slug)
        if not found or not marketplace_product_available(db, found):
            raise HTTPException(404, "That product is not available")
        detail_product = decorate(db, [found])[0]
        if document_id or section_id:
            try:
                placement = _cart_section_placement(db, found["id"], document_id, section_id)
            except HTTPException:
                placement = None
            if placement:
                detail_product = apply_placement_overrides(detail_product, placement)
                document = db.get(ContentDocument, document_id)
                section = next((row for row in ((document.data or {}).get("sections") or [])
                                if isinstance(row, dict) and str(row.get("id") or "") == section_id), None) if document else None
                if section and str(section.get("showSectionPrice", "true")).lower() in {"false", "0", "no"}:
                    detail_product["price"] = detail_product.get("basePrice", detail_product["price"])
                    detail_product["compareAt"] = detail_product.get("baseCompareAt")
                    detail_product["discount"] = detail_product.get("baseDiscount")
        merchant = find_merchant(db, found["merchantId"])
        related = [p for p in product_rows(db)
                   if marketplace_product_available(db, p) and p["id"] != found["id"]
                   and (p.get("merchantId") == found.get("merchantId") or p.get("category") == found.get("category"))][:8]
        reviews = db.scalars(select(Review).where(Review.product_id == found["id"])).all()
        return {
            "product": public_products(db, [detail_product])[0],
            "merchant": store_card(db, merchant) if merchant else {},
            "reviews": [public_review_data(review) for review in reviews],
            "related": public_products(db, decorate(db, related)),
            "shipping": [
                {"label": "Standard", "detail": "2-5 working days, tracked end to end"},
                {"label": "Express", "detail": "1-2 working days where available"},
            ],
            "returns": "30-day returns. Free on orders above $120.",
        }


def _is_on_sale(product: dict) -> bool:
    """A product carrying a live discount, priced from its own record."""
    price = float(product.get("price") or 0)
    compare_at = float(product.get("compareAt") or 0)
    return compare_at > price > 0


def _paid_units_by_window(db, sections, fallback: dict[str, int]) -> dict[int, dict[str, int]]:
    """Paid-unit counts for every window a page's feeds ask for.

    Window 0 means every paid sale ever, which is what best sellers counts. Any
    other window is counted on its own, so a section that says "the last 7 days"
    is never ranked with the platform's 30-day figure.
    """
    windows = {0, 30}
    for section in sections or []:
        if not isinstance(section, dict):
            continue
        try:
            windows.add(int(feed_rule(section).get("window") or 0))
        except (TypeError, ValueError):
            continue
    counts: dict[int, dict[str, int]] = {30: fallback}
    for window in sorted(windows):
        if window in counts:
            continue
        counts[window] = paid_marketplace_product_units(db, days=window or None)
    return counts


def _units_for(window: int, paid_units: dict[str, int], units_by_window: dict[int, dict[str, int]]) -> dict[str, int]:
    """The paid-unit counts for one feed's window."""
    if not window:
        return (units_by_window or {}).get(0, paid_units)
    return (units_by_window or {}).get(window, paid_units)


def resolve_cms_product_source(section: dict, decorated: list[dict], public_by_id: dict[str, dict],
                               paid_units: dict[str, int], flash_ids: Optional[set[str]] = None,
                               units_by_window: Optional[dict[int, dict[str, int]]] = None) -> list[dict]:
    """Resolve an automatic product section from the public product pool.

    ``assigned`` remains placement-driven. Automatic feeds are read-only views
    over approved, publicly sellable products, and each ranks by the rule the
    contract declares for it - so Trending (units per day over a short window)
    and Best sellers (total paid units, all time) cannot be the same list behind
    two names. ``flash_ids`` is accepted for callers that still pass a live
    promotion; no feed reads it now.
    """
    source = source_of(section)
    if not source or source == "assigned" or source not in CMS_PRODUCT_SOURCES:
        return []
    rule = feed_rule(section)
    primary = str(rule.get("primary") or "units").strip().lower()
    window = int(rule.get("window") or 0)
    minimum = int(rule.get("minimum") or 0)
    rows = list(decorated)

    if minimum > 0 and primary in {"units", "velocity"}:
        units = _units_for(window, paid_units, units_by_window)
        rows = [product for product in rows if units.get(product.get("id", ""), 0) >= minimum]

    if primary in {"units", "velocity"}:
        units = _units_for(window, paid_units, units_by_window)
        rows = sorted(rows, key=lambda product: str(product.get("createdAt") or ""), reverse=True)
        rows.sort(key=lambda product: -units.get(product.get("id", ""), 0))
    elif primary == "created_desc":
        if window > 0:
            cutoff = now() - timedelta(days=window)
            rows = [product for product in rows
                    if (moment_of(product.get("createdAt")) or cutoff) >= cutoff]
        rows = sorted(rows, key=lambda product: str(product.get("createdAt") or ""), reverse=True)
    elif primary == "discount_pct":
        rows = [product for product in rows if _is_on_sale(product)]
        rows.sort(key=lambda product: -(
            (float(product.get("compareAt") or 0) - float(product.get("price") or 0))
            / max(float(product.get("compareAt") or 1), 1)
        ))
    elif primary == "related":
        return []
    else:
        rows = sorted(rows, key=lambda product: str(product.get("createdAt") or ""), reverse=True)

    wanted = selector_of(section)
    if wanted:
        if source == "category":
            rows = [product for product in rows if product.get("category") == wanted]
        else:
            rows = [product for product in rows if wanted in (product.get("collections") or [])]

    limit = int(section.get("limit") or 0)
    if limit > 0:
        rows = rows[:min(limit, 60)]
    return [public_by_id[product["id"]] for product in rows if product.get("id") in public_by_id]

def _section_diagnostics(db, document, published_sections: list) -> dict:
    """Why each section is, or is not, on the shop.

    "The database has five sections and the API returns four" is the hardest
    thing to see from outside, so the response answers it itself: one row per
    section, naming the gate that decided.
    """
    from core import SectionPlacement, latest_draft, section_visible
    from cms_sections import placement_is_live, section_is_live, selection_mode_of

    if document is None:
        return {"page": None, "sections": [], "note": "no home page document exists"}

    def index(data) -> dict:
        return {str(row.get("id")): row for row in (data or {}).get("sections") or []
                if isinstance(row, dict) and row.get("id")}

    published = index(document.data)
    draft_row = latest_draft(db, document.id)
    draft = index(draft_row.data if draft_row is not None else {})
    served = {str(section.get("id")) for section in published_sections}
    moment = now()
    rows: dict = {}
    for row in db.scalars(select(SectionPlacement).where(
            SectionPlacement.document_id == document.id)).all():
        rows.setdefault(str(row.section_id), []).append(row)

    out = []
    for section_id in sorted(set(published) | set(draft)):
        section = published.get(section_id) or draft.get(section_id) or {}
        placements = rows.get(section_id, [])
        live_rows = [row for row in placements if placement_is_live(row, moment)]
        if section_id not in published:
            gate, reason = "draft", "draft only — the page has not been published since this section was added"
        elif str(document.status) != "published":
            gate, reason = "page", "the page itself is not published"
        elif not section_visible(section):
            gate, reason = "hidden", "switched off in the editor (visible: false)"
        elif not section_is_live(section, moment):
            gate, reason = "window", "the section's own window has closed (startsAt / endsAt)"
        elif placements and not live_rows:
            gate, reason = "products-expired", "on the page, but every product in it has expired"
        elif not placements and selection_mode_of(section) == "manual":
            gate, reason = "empty", "on the page, but it holds no products"
        else:
            gate, reason = "live", "on the page"
        out.append({
            "id": section_id,
            "name": section.get("name") or section.get("type"),
            "type": section.get("type"),
            "selectionMode": selection_mode_of(section),
            "source": section.get("source"),
            "presentation": section.get("presentation"),
            "visible": section_visible(section),
            "startsAt": section.get("startsAt"),
            "endsAt": section.get("endsAt"),
            "sectionLive": section_is_live(section, moment),
            "inDraft": section_id in draft,
            "inPublished": section_id in published,
            "onPage": section_id in served,
            "placements": len(placements),
            "livePlacements": len(live_rows),
            "gate": gate,
            "reason": reason,
        })
    return {"page": {"id": document.id, "status": document.status,
                     "sectionsStored": len(published), "sectionsServed": len(served)},
            "sections": out}


@app.get("/catalog/home")
def home():
    """The marketplace homepage. Everything here is CMS-managed."""
    with SessionLocal() as db:
        # STRICT FILTER: Only approved products appear on homepage
        all_items = product_rows(db)
        items = [p for p in all_items if marketplace_product_available(db, p)]
        decorated = decorate(db, items)
        public_by_id = {item["id"]: item for item in public_products(db, decorated)}
        base_prices = {item["id"]: float(item.get("price") or 0) for item in items}
        paid_units = paid_marketplace_product_units(db, days=30)
        def safe_products(rows: list[dict]) -> list[dict]:
            return [public_by_id[row["id"]] for row in rows if row.get("id") in public_by_id]
        cats = category_rows(db)
        cols = collection_rows(db)
        ms = merchant_rows(db)
        brands = sorted(
            [b for b in brand_rows(db) if b.get("visible", True)],
            key=lambda b: (int(b.get("position", 0)), str(b.get("name", "")).lower()),
        )
        sale = next((s for s in db.scalars(select(FlashSale)).all()
                     if sale_status(s) == "live" and feature_state(db, "promotions")), None)
        flash_ids = {
            item.product_id for item in db.scalars(
                select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)
            ).all()
        } if sale else set()

        doc = db.get(ContentDocument, "doc_marketplace_home")
        from media_refs import resolve_media_tree
        published_sections = resolve_media_tree(db, visible_published_sections(doc))
        content = {"sections": published_sections}
        section_diagnostics = _section_diagnostics(db, doc, published_sections)
        units_by_window = _paid_units_by_window(db, published_sections, paid_units)

        # CMS owns the published section structure. SectionPlacement owns the
        # approved membership of curated/product sections. Seller requests never
        # reach shoppers until Admin approval creates a placement row.
        placement_products: dict[str, list[dict]] = {}
        #: Every placement row for a visible section, before any product check.
        placement_counts: dict[str, int] = {}
        manual_diagnostics: dict[str, dict] = {}
        if doc and doc.status == "published":
            product_by_id = {p.get("id"): p for p in items}
            current_time = now()
            visible_sections = {s.get("id"): s for s in published_sections if is_product_section(s)}
            placement_rows = db.scalars(
                select(SectionPlacement).where(SectionPlacement.document_id == doc.id)
            ).all()
            for row in sorted(placement_rows, key=lambda item: (item.section_id, item.position, item.created_at)):
                # The product's own window inside the section: when it runs out
                # the product drops out silently and the section carries on.
                if row.section_id not in visible_sections:
                    continue
                # Counted before the window check: the diagnostic has to show a
                # section that holds rows even when every one of them expired.
                placement_counts[row.section_id] = placement_counts.get(row.section_id, 0) + 1
                if not placement_is_live(row, current_time):
                    continue
                product = product_by_id.get(row.product_id)
                if not product:
                    continue
                placement_products.setdefault(row.section_id, []).append(
                    apply_placement_overrides(public_by_id[product["id"]], row)
                )
            for section in visible_sections.values():
                if selection_mode_of(section) == "automatic":
                    # A section may name its own sale: then it shows that sale's
                    # products at that sale's prices, and carries its clock. That
                    # is what lets two discount sections sit on one page without
                    # showing the same items or sharing a countdown.
                    sale_id = str(section.get("saleId") or "").strip()
                    if sale_id:
                        rows = db.scalars(
                            select(FlashSaleItem).where(FlashSaleItem.sale_id == sale_id)
                        ).all()
                        picked = []
                        for item in sorted(rows, key=lambda r: (r.position or 0, r.id)):
                            product = public_by_id.get(item.product_id)
                            if not product:
                                continue
                            priced = dict(product)
                            if item.sale_price:
                                base = base_prices.get(item.product_id) or product.get("price") or 0
                                priced["compareAt"] = base
                                priced["price"] = item.sale_price
                                priced["discount"] = (
                                    round(item.discount_percent)
                                    if item.discount_percent
                                    else (round((1 - item.sale_price / base) * 100) if base else 0)
                                )
                            picked.append(priced)
                        placement_products[section["id"]] = picked
                        sale = db.get(FlashSale, sale_id)
                        if sale and sale.ends_at and not section.get("endsAt"):
                            section["endsAt"] = iso(sale.ends_at)
                        continue
                    placement_products[section["id"]] = resolve_cms_product_source(
                        section, decorated, public_by_id, paid_units, flash_ids, units_by_window,
                    )

            # For every manual section with no placements, record exactly why.
            # This is what the admin shows in the section editor as "why is this
            # section empty?" — the same reason reaches the CMS UI over the API.
            for section in visible_sections.values():
                if selection_mode_of(section) != "manual":
                    continue
                sid = section.get("id")
                if sid in placement_products and placement_products[sid]:
                    continue
                tag_key = f"{doc.id}__{sid}"
                tagged = [p for p in items if tag_key in (p.get("section_tags") or [])]
                approved_tagged = [p for p in tagged if p.get("status") == "approved"]
                placed = placement_counts.get(sid, 0)
                if placed:
                    # The rows exist; only the product side failed. Calling this
                    # "empty" would contradict the database.
                    reason = ("products are placed in this section but none are available on the "
                              "marketplace — check approval, stock and the seller's status")
                elif not tagged:
                    reason = "no products are tagged for this section in the product form"
                elif not approved_tagged:
                    reason = "products are tagged but none have been approved yet"
                else:
                    reason = "products are approved but no placement was created — re-save the product"
                manual_diagnostics[sid] = {
                    "placed": placed,
                    "assigned": len(placement_products.get(sid, [])),
                    "tagged": len(tagged),
                    "approved": len(approved_tagged),
                    "reason": reason,
                }

        live_banners = [b for b in banner_rows(db) if b.get("active", True)]
        flash_items = []
        if sale:
            ids = [i.product_id for i in db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()]
            flash_items = [p for p in decorated if p["id"] in ids]

        return {
            "banners": sorted(live_banners, key=lambda b: b.get("position", 0)),
            "content": content,
            "placements": placement_products,
            "manualDiagnostics": manual_diagnostics,
            "sectionsDiagnostics": section_diagnostics,
            "categories": sorted([{**c, "count": sum(p.get("category") == c.get("slug") for p in items)}
                                  for c in cats if c.get("visible", True)], key=lambda c: c.get("position", 0)),
            "collections": [{**c, "count": sum(c["slug"] in (p.get("collections") or []) for p in items),
                             "products": safe_products([p for p in decorated if c["slug"] in (p.get("collections") or [])][:4])}
                            for c in cols if c.get("visible", True)],
            "featured": safe_products(sorted(
                decorated,
                key=lambda p: (
                    not bool(p.get("featured")),
                    -((public_by_id[p["id"]].get("rating") or 0) * 100
                      + public_by_id[p["id"]].get("reviewCount", 0)),
                ),
            )[:8]),
            "trending": safe_products(sorted(decorated, key=lambda p: -paid_units.get(p["id"], 0))[:8]),
            "newArrivals": safe_products(sorted(decorated, key=lambda p: p.get("createdAt", ""), reverse=True)[:8]),
            "under100": safe_products([p for p in decorated if p["price"] < 100][:8]),
            "official": safe_products([p for p in decorated if p.get("merchantId") == "ferixas-official"][:4]),
            "flashSale": ({"id": sale.id, "name": sale.name, "headline": sale.headline,
                           "endsAt": iso(sale.ends_at), "bannerUrl": sale.banner_url,
                           "products": safe_products(flash_items[:8])} if sale else None),
            "stores": [store_card(db, m) for m in ms if is_public_store(m)],
            # Hook for a future CMS `featured_brands` section. The existing
            # document contract remains untouched; clients can opt into this
            # data without requiring a schema migration.
            "brands": brands,
            "stats": {"products": len(items), "merchants": len(ms), "categories": len(cats)},
        }


@app.get("/catalog/category")
def category(slug: str, sort: str = "relevance"):
    with SessionLocal() as db:
        found = next((c for c in category_rows(db) if c["slug"] == slug and public_taxonomy(c)), None)
        if not found:
            raise HTTPException(404, "That category does not exist")
    return {"category": found, **products(category=slug, sort=sort)}


@app.get("/catalog/collections")
def collections():
    with SessionLocal() as db:
        items = decorate(db, [p for p in product_rows(db) if marketplace_product_available(db, p)])
        return {"collections": [{**c, "count": sum(c["slug"] in (p.get("collections") or []) for p in items),
                                 "products": public_products(db, [p for p in items if c["slug"] in (p.get("collections") or [])][:3])}
                                for c in collection_rows(db) if public_taxonomy(c)]}


@app.get("/catalog/collection")
def collection(slug: str, sort: str = "relevance"):
    with SessionLocal() as db:
        found = next((c for c in collection_rows(db) if c["slug"] == slug and public_taxonomy(c)), None)
        if not found:
            raise HTTPException(404, "That collection does not exist")
    return {"collection": found, **products(collection=slug, sort=sort, perPage=48)}


@app.get("/catalog/stores")
def stores(search: Optional[str] = None, sort: str = "top"):
    with SessionLocal() as db:
        rows = [store_card(db, m) for m in merchant_rows(db) if is_public_store(m)]
        q = (search or "").lower()
        rows = [m for m in rows if not q or q in m["name"].lower() or q in (m.get("tagline") or "").lower()]
        if sort == "new":
            rows.sort(key=lambda m: (m.get("since", ""), m.get("id", "")), reverse=True)
        elif sort == "products":
            rows.sort(key=lambda m: (-int(m.get("productCount") or 0), str(m.get("name") or "").casefold(), str(m.get("id") or "")))
        else:
            rows.sort(key=lambda m: (-((m.get("rating") or 0) * 100 + (m.get("followers") or 0) / 100), str(m.get("name") or "").casefold(), str(m.get("id") or "")))
        return {"stores": rows, "total": len(rows)}


@app.get("/catalog/store")
def store(slug: str):
    with SessionLocal() as db:
        merchant = find_merchant(db, slug)
        if not is_public_store(merchant):
            raise HTTPException(404, "No store at that address")
        
        # STRICT CATALOG ISOLATION: Only display APPROVED products belonging to this specific merchant_id.
        # Platform products must NOT mix in.
        # Everything carrying this merchant's id is theirs. Seller listings are
        # checked the strict way; the platform's own catalogue carries the
        # platform merchant's id, which is why its store page had been empty.
        raw_owned = merchant_catalogue(db, merchant["id"])
        owned = decorate(db, raw_owned)
        
        public_profile = store_card(db, merchant)
        followers = merchant_follower_count(db, merchant["id"])
        stats = {
            "products": len(owned),
            "rating": public_profile.get("rating"),
            "reviewCount": public_profile.get("reviewCount", 0),
            "followers": followers,
            "follower_count": followers,
            "total_reviews": public_profile.get("reviewCount", 0),
            "average_rating": public_profile.get("rating"),
        }
        return {
            "store": public_profile,
            "about": merchant.get("about", ""),
            "location": merchant.get("location", ""),
            "responseRate": merchant.get("responseRate") if merchant.get("responseRateVerified") else None,
            "fulfilmentRate": merchant.get("fulfilmentRate") if merchant.get("fulfilmentRateVerified") else None,
            "products": public_products(db, owned),
            # The three store bands. Each one is answered by a real table: a live
            # sale price, the seller's own pin list, and units actually ordered.
            # Undecorated rows: the band needs the list price to strike through, and
            # decorating twice would make the sale price look like the original.
            "onSale": public_products(db, merchant_on_sale(db, raw_owned)),
            # Each live sale separately, so a flash band and a deal band can show
            # different products at different prices, the way the homepage does.
            "sales": [
                {
                    "id": sale["id"],
                    "name": sale["name"],
                    "endsAt": sale["endsAt"],
                    "products": public_products(db, sale["products"]),
                }
                for sale in merchant_sales(db, merchant["id"])
            ],
            "picks": public_products(db, merchant_picks(db, merchant, owned)),
            "bestSellers": public_products(db, merchant_best_sellers(db, owned)),
            "bestSellerUnits": {
                p["id"]: p.get("unitsSold", 0)
                for p in merchant_best_sellers(db, owned)
            },
            "categories": [
                {"slug": c["slug"], "name": c.get("name", c["slug"]),
                 "count": sum(1 for p in owned if p.get("category") == c["slug"])}
                for c in sorted(category_rows(db), key=lambda c: c.get("position", 0))
                if any(p.get("category") == c["slug"] for p in owned)
            ],
            "stats": stats,
        }


@app.get("/search")
def search(q: str = ""):
    with SessionLocal() as db:
        needle = q.lower()
        items = decorate(db, [p for p in product_rows(db)
                              if marketplace_product_available(db, p)
                              and needle in json.dumps(public_product_fields(p)).lower()])
        found_stores = [store_card(db, m) for m in merchant_rows(db) if is_public_store(m) and needle in m["name"].lower()]
        return {"query": q, "products": public_products(db, items[:24]), "stores": found_stores,
                "categories": [c for c in category_rows(db) if public_taxonomy(c) and needle in c.get("name", "").lower()],
                "suggestions": []}


# ── Seller Follow System ───────────────────────────────────────────────────

@app.post("/sellers/{merchant_id}/follow")
def follow_seller(merchant_id: str, x_session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Follow a seller to get updates about their products."""
    with SessionLocal() as db:
        user = require_user(db, x_session)
        user = db.scalar(select(User).where(User.id == user.id).with_for_update()) or user
        merchant = find_merchant(db, merchant_id)
        if not merchant or merchant.get("status", "active") != "active" or not merchant.get("marketplaceEnabled", True):
            raise HTTPException(404, "Seller not found")
        
        raw_followed = (user.settings or {}).get("followed_sellers", [])
        followed = list(dict.fromkeys(str(item) for item in raw_followed)) if isinstance(raw_followed, list) else []
        if merchant["id"] not in followed:
            followed.append(merchant["id"])
            user.settings = {**(user.settings or {}), "followed_sellers": followed}
            record_merchant_follow_activity(db, merchant, "follow")
            db.commit()
            return {"following": True, "follower_count": merchant_follower_count(db, merchant["id"])}
        
        return {"following": True, "message": "Already following this seller"}


@app.delete("/sellers/{merchant_id}/follow")
def unfollow_seller(merchant_id: str, x_session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Unfollow a seller."""
    with SessionLocal() as db:
        user = require_user(db, x_session)
        user = db.scalar(select(User).where(User.id == user.id).with_for_update()) or user
        merchant = find_merchant(db, merchant_id)
        if not merchant or merchant.get("status", "active") != "active" or not merchant.get("marketplaceEnabled", True):
            raise HTTPException(404, "Seller not found")
        
        raw_followed = (user.settings or {}).get("followed_sellers", [])
        followed = list(dict.fromkeys(str(item) for item in raw_followed)) if isinstance(raw_followed, list) else []
        if merchant["id"] in followed:
            followed.remove(merchant["id"])
            user.settings = {**(user.settings or {}), "followed_sellers": followed}
            record_merchant_follow_activity(db, merchant, "unfollow")
            db.commit()
            return {"following": False, "follower_count": merchant_follower_count(db, merchant["id"])}
        
        return {"following": False, "message": "Not following this seller"}


@app.get("/sellers/{merchant_id}/following")
def check_following(merchant_id: str, x_session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Check if current user is following a seller."""
    with SessionLocal() as db:
        user = get_user(db, x_session)
        if not user:
            return {"following": False}
        
        merchant = find_merchant(db, merchant_id)
        if not merchant or merchant.get("status", "active") != "active" or not merchant.get("marketplaceEnabled", True):
            raise HTTPException(404, "Seller not found")
        followed = (user.settings or {}).get("followed_sellers", [])
        followed = followed if isinstance(followed, list) else []
        return {"following": merchant["id"] in followed}


# ── Shopper session ────────────────────────────────────────────────────────

@app.post("/auth/register")
def register(p: RegisterIn, x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        email = str(p.email).lower()
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(409, "An account already uses that email")
        user = User(id="usr_" + uuid.uuid4().hex[:12], name=p.name.strip(), email=email,
                    password_hash=hash_password(p.password),
                    settings={"language": "English", "currency": "USD", "marketingEmails": True,
                              "orderEmails": True, "smsUpdates": False, "profilePublic": False})
        if not feature_state(db, "new_signups"):
            raise HTTPException(503, "New account sign-ups are temporarily closed.")
        db.add(user)
        # The wishlist and the session both point at the new user. Without a
        # flush SQLAlchemy has no relationship to order the inserts by, so it
        # wrote the session first and the foreign key rejected the whole signup.
        db.flush()
        db.add(Wishlist(id="wish_" + uuid.uuid4().hex[:10], user_id=user.id, product_ids=[]))
        token = secrets.token_urlsafe(32)
        db.add(SessionToken(token=token, user_id=user.id, expires_at=now() + timedelta(days=SESSION_DAYS)))
        db.commit()
        welcome(to=user.email, name=user.name)
        return {"token": token, "user": public_user(user), "cartId": x_cart or "cart_" + uuid.uuid4().hex[:12]}


@app.post("/auth/login")
def login(p: LoginIn, x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == str(p.email).lower()))
        if not user or not verify_password(p.password, user.password_hash):
            raise HTTPException(401, "Email or password is incorrect")
        if getattr(user, "is_blocked", False):
            # Deliberately the same wording as a wrong password, so the endpoint
            # does not confirm that an address exists to whoever is probing it.
            raise HTTPException(403, "This account is not able to sign in. Contact support.")
        user.last_login_at = now()
        token = secrets.token_urlsafe(32)
        db.add(SessionToken(token=token, user_id=user.id, expires_at=now() + timedelta(days=SESSION_DAYS)))
        db.commit()
        return {"token": token, "user": public_user(user), "cartId": x_cart or "cart_" + uuid.uuid4().hex[:12]}


@app.post("/auth/logout")
def logout(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        if session and (row := db.get(SessionToken, session)):
            db.delete(row)
            db.commit()
    return {"ok": True}


@app.get("/auth/me")
def me(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = get_user(db, session)
        if not user:
            # This used to answer 200 with {"user": null}, so a client could not
            # tell a signed-out state from a broken one, and a blocked account
            # looked exactly like a signed-out one.
            raise HTTPException(401, "Please sign in to continue")
        viewing = impersonation_for(db, session)
        return {"user": public_user(user),
                # The storefront shows a banner and hides every write control.
                "viewingAs": {"operator": viewing.staff_email,
                              "expiresAt": iso(viewing.expires_at)} if viewing else None}


# ── Cart ───────────────────────────────────────────────────────────────────

def cart_for(db, user_id, cart_id):
    return _cart_for(db, user_id, cart_id) or Cart(id=cart_id or "cart_empty", lines=[])


def _cart_section_placement(db, product_id: str, document_id: Optional[str], section_id: Optional[str]):
    if bool(document_id) != bool(section_id):
        raise HTTPException(422, "A section offer needs both its page and section identifiers.")
    if not document_id or not section_id:
        return None
    document = db.get(ContentDocument, document_id)
    section = next((row for row in ((document.data or {}).get("sections") or [])
                    if isinstance(row, dict) and str(row.get("id") or "") == section_id), None) if document else None
    placement = db.scalar(select(SectionPlacement).where(
        SectionPlacement.product_id == product_id,
        SectionPlacement.document_id == document_id,
        SectionPlacement.section_id == section_id,
    ))
    if (not document or document.status != "published" or not section
            or section.get("visible", True) is False or not section_is_live(section)
            or not is_manual_product_section(section) or not placement or not placement_is_live(placement)):
        raise HTTPException(409, "That section offer is no longer live. Refresh the page and add the current offer.")
    return placement


@app.get("/cart")
def get_cart(session: Optional[str] = Query(None), cartId: Optional[str] = Query(None),
             x_session: Optional[str] = Header(None, alias="X-Ferix-Session"),
             x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = require_user(db, session or x_session)
        return cart_payload(db, cart_for(db, user.id, cartId or x_cart))


@app.post("/cart/items")
def add_cart(p: CartItemIn, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
             x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, p.cartId or x_cart)
        product = find_product(db, p.productId)
        if not product or not marketplace_product_available(db, product):
            raise HTTPException(404, "That product is not available")
        placement = _cart_section_placement(db, p.productId, p.documentId, p.sectionId)
        current_price = float(decorate(db, [product])[0]["price"])
        if placement:
            document = db.get(ContentDocument, p.documentId)
            section = next((row for row in ((document.data or {}).get("sections") or [])
                            if isinstance(row, dict) and str(row.get("id") or "") == p.sectionId), None) if document else None
            if section and str(section.get("showSectionPrice", "true")).lower() not in {"false", "0", "no"}:
                current_price = float(placement.price or current_price)
        if p.expectedPrice is not None and abs(float(p.expectedPrice) - current_price) > 0.005:
            raise HTTPException(409, "The price changed. Refresh the page and review the current price before adding it.")
        raw = next((x for x in cart.lines if x["productId"] == p.productId and x.get("variant") == p.variant
                    and x.get("documentId") == p.documentId and x.get("sectionId") == p.sectionId), None)
        already = int(raw.get("qty", 0)) if raw else 0
        if placement and int(placement.quantity or 0) > 0 and already + p.qty > int(placement.quantity):
            left = max(0, int(placement.quantity) - already)
            raise HTTPException(409, f"Only {left} more available in this section.")
        stock = max(0, int(product.get("stock") or 0))
        if stock and already + p.qty > stock:
            raise HTTPException(409, f"Only {max(0, stock - already)} available in stock.")
        if raw:
            raw["qty"] = min(99, raw["qty"] + p.qty)
        else:
            line = {"productId": p.productId, "variant": p.variant, "qty": p.qty}
            if p.documentId and p.sectionId:
                line.update({"documentId": p.documentId, "sectionId": p.sectionId})
            cart.lines = (cart.lines or []) + [line]
        db.commit()
        return cart_payload(db, cart)


@app.patch("/cart/items")
def set_cart(p: CartQtyIn, session: Optional[str] = Header(None, alias="X-Ferix-Session"), x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, p.cartId or x_cart)
        raw = next((line for line in (cart.lines or []) if line_key(line) == p.key), None)
        if raw and p.qty > 0:
            product = find_product(db, raw["productId"])
            if not product or not marketplace_product_available(db, product):
                raise HTTPException(409, "That product is no longer available.")
            stock = max(0, int(product.get("stock") or 0))
            if stock and p.qty > stock:
                raise HTTPException(409, f"Only {stock} available in stock.")
            if raw.get("documentId") and raw.get("sectionId"):
                placement = _cart_section_placement(db, raw["productId"], raw["documentId"], raw["sectionId"])
                if int(placement.quantity or 0) > 0 and p.qty > int(placement.quantity):
                    raise HTTPException(409, f"Only {int(placement.quantity)} available in this section.")
        cart.lines = [x for x in cart.lines if line_key(x) != p.key or p.qty == 0]
        for line in cart.lines:
            if line_key(line) == p.key:
                line["qty"] = p.qty
        db.commit()
        return cart_payload(db, cart)


@app.delete("/cart/items")
def remove_cart(p: CartKeyIn, session: Optional[str] = Header(None, alias="X-Ferix-Session"), x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, p.cartId or x_cart)
        cart.lines = [x for x in cart.lines if line_key(x) != p.key]
        db.commit()
        return cart_payload(db, cart)


@app.post("/cart/clear")
def clear_cart(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, None)
        cart.lines = []
        db.commit()
        return cart_payload(db, cart)


@app.post("/cart/save-for-later")
def save_for_later(p: CartKeyIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, None)
        product_id = p.key.split("::", 1)[0]
        wish = db.scalar(select(Wishlist).where(Wishlist.user_id == user.id))
        if wish and product_id not in (wish.product_ids or []):
            wish.product_ids = (wish.product_ids or []) + [product_id]
        cart.lines = [x for x in cart.lines if line_key(x) != p.key]
        db.commit()
        return cart_payload(db, cart)


# ── Account ────────────────────────────────────────────────────────────────

def user_reviews(db, user_id: str) -> list[dict]:
    """Every review a shopper has written, each carrying its product for the UI."""
    by_id = {p["id"]: p for p in product_rows(db)}
    rows_out = []
    for r in db.scalars(select(Review).where(Review.user_id == user_id)).all():
        data = dict(r.data or {})
        data["id"] = r.id
        data["productId"] = r.product_id
        data["product"] = by_id.get(r.product_id)
        rows_out.append(data)
    return rows_out


@app.get("/account")
def account(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        wish = db.scalar(select(Wishlist).where(Wishlist.user_id == user.id))
        addresses = db.scalars(select(Address).where(Address.user_id == user.id)).all()
        orders = [o for o in db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.placed_at.desc())).all()
                  if str((o.data or {}).get("channel") or "").lower() == "marketplace"]
        by_id = {p["id"]: p for p in product_rows(db)}
        wishlist = [by_id[x] for x in (wish.product_ids if wish else []) if x in by_id]
        rows = [o.data for o in orders]
        settled = [o for o in rows if str(o.get("payment") or "").lower() in {"paid", "captured", "succeeded", "settled"}
                   and o.get("fulfillment") != "cancelled"]
        spent = round(sum(o.get("total", 0) for o in settled), 2)
        reviews = user_reviews(db, user.id)
        # Follow relationships store canonical seller IDs; the marketplace resolves them to cards.
        followed = (user.settings or {}).get("followed_sellers", [])
        return {
            "user": public_user(user), "orders": rows[:5],
            "activeOrders": sum(o.get("fulfillment") not in {"delivered", "cancelled"} for o in rows),
            "wishlist": wishlist, "addresses": [a.data for a in addresses],
            "reviews": reviews, "follows": followed,
            "stats": {"orderCount": len(rows), "spent": spent,
                      "averageOrder": round(spent / len(settled), 2) if settled else 0,
                      "wishlistCount": len(wishlist), "addressCount": len(addresses),
                      "reviewCount": len(reviews), "since": iso(user.created_at)},
        }


@app.get("/account/orders")
def account_orders(status: Optional[str] = None, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        everything = [o.data for o in db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.placed_at.desc())).all()
                      if str((o.data or {}).get("channel") or "").lower() == "marketplace"]
        rows = everything
        if status and status != "all":
            rows = [o for o in everything if o.get("fulfillment") == status]
        return {"orders": rows, "counts": {
            "all": len(everything),
            "processing": sum(o.get("fulfillment") == "processing" for o in everything),
            "shipped": sum(o.get("fulfillment") == "shipped" for o in everything),
            "delivered": sum(o.get("fulfillment") == "delivered" for o in everything)}}


@app.get("/account/orders/detail")
def order_detail(orderId: str, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = next((o for o in db.scalars(select(Order).where(Order.user_id == user.id)).all()
                    if str((o.data or {}).get("channel") or "").lower() == "marketplace"
                    and (o.id == orderId or (o.data or {}).get("number") == orderId)), None)
        if not row:
            raise HTTPException(404, "We could not find that order")
        order = row.data or {}
        by_id = {p["id"]: p for p in product_rows(db)}
        seen: list[str] = []
        for item in order.get("items", []):
            found = by_id.get(item.get("productId"))
            if found and found.get("merchantId") and found["merchantId"] not in seen:
                seen.append(found["merchantId"])
        merchants = [store_card(db, m) for m in (find_merchant(db, mid) for mid in seen) if m]
        return {"order": order, "merchants": merchants}


@app.post("/account/orders/reorder")
def reorder(p: ReorderIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = db.get(Order, p.orderId)
        order_data = row.data or {} if row else {}
        if (not row or row.user_id != user.id
                or str(order_data.get("channel") or "").lower() != "marketplace"
                or str(order_data.get("payment") or "").lower() not in {"paid", "captured", "succeeded", "settled"}
                or order_data.get("fulfillment") == "cancelled"):
            raise HTTPException(404, "We could not find that order")
        cart = cart_for(db, user.id, None)
        added = 0
        for item in (row.data or {}).get("items", []):
            raw = next((x for x in cart.lines if x["productId"] == item["productId"] and x.get("variant") == item.get("variant")), None)
            if raw:
                raw["qty"] = min(99, raw["qty"] + item["qty"])
            else:
                cart.lines = (cart.lines or []) + [{"productId": item["productId"], "variant": item.get("variant"), "qty": item["qty"]}]
            added += 1
        db.commit()
        return {"added": added, "cart": cart_payload(db, cart)}


@app.get("/account/addresses")
def addresses(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        return {"addresses": [a.data for a in db.scalars(select(Address).where(Address.user_id == user.id)).all()]}


@app.post("/account/addresses")
def add_address(p: AddressIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        data = p.model_dump()
        address_id = data.pop("id", None) or "addr_" + uuid.uuid4().hex[:10]
        data["id"] = address_id
        db.add(Address(id=address_id, user_id=user.id, data=data))
        db.commit()
        return {"addresses": [a.data for a in db.scalars(select(Address).where(Address.user_id == user.id)).all()], "address": data}


@app.patch("/account/addresses")
def update_address(p: AddressPatchIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = db.get(Address, p.id)
        if not row or row.user_id != user.id:
            raise HTTPException(404, "That address is not on your account")
        row.data = {**row.data, **p.model_dump(exclude_none=True)}
        db.commit()
        return {"addresses": [a.data for a in db.scalars(select(Address).where(Address.user_id == user.id)).all()], "address": row.data}


@app.delete("/account/addresses")
def delete_address(p: IdIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = db.get(Address, p.id)
        if row and row.user_id == user.id:
            db.delete(row)
            db.commit()
        return {"addresses": [a.data for a in db.scalars(select(Address).where(Address.user_id == user.id)).all()]}


@app.patch("/account/settings")
def settings(p: SettingsIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        data = p.model_dump(exclude_none=True)
        user.settings = {**(user.settings or {}), **{k: v for k, v in data.items() if k not in {"name", "phone"}}}
        user.name = data.get("name", user.name)
        user.phone = data.get("phone", user.phone)
        db.commit()
        return {"user": public_user(user), "settings": user.settings}


@app.get("/account/settings")
def get_settings(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        return {"user": public_user(user), "settings": user.settings}


@app.get("/account/wishlist")
def wishlist(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        wish = db.scalar(select(Wishlist).where(Wishlist.user_id == user.id))
        ids = wish.product_ids if wish else []
        return {"wishlist": [p for p in product_rows(db) if p["id"] in ids and marketplace_product_available(db, p)]}


@app.post("/account/wishlist/toggle")
def toggle_wishlist(p: ProductIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        product = find_product(db, p.productId)
        if not product or not marketplace_product_available(db, product):
            raise HTTPException(404, "That product is not available")
        wish = db.scalar(select(Wishlist).where(Wishlist.user_id == user.id))
        if not wish:
            wish = Wishlist(id="wish_" + uuid.uuid4().hex[:10], user_id=user.id, product_ids=[])
            db.add(wish)
        ids = list(wish.product_ids or [])
        saved = p.productId not in ids
        ids.append(p.productId) if saved else ids.remove(p.productId)
        wish.product_ids = ids
        db.commit()
        return {"saved": saved, "wishlist": [x for x in product_rows(db) if x["id"] in ids and marketplace_product_available(db, x)]}


@app.get("/account/reviews")
def reviews(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        return {"reviews": user_reviews(db, user.id)}


@app.post("/account/reviews")
def add_review(p: ReviewIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        if not feature_state(db, "reviews"):
            raise HTTPException(503, "Reviews are switched off at the moment.")
        user = require_user(db, session)

        # A review is only for a shopper who has received the product. The
        # verified flag used to be hardcoded True here, so every review - from
        # anyone, about anything - was stamped as verified and carried no
        # purchase behind it.
        received = False
        for past in db.scalars(select(Order).where(Order.user_id == user.id)).all():
            order = past.data or {}
            if str(order.get("payment") or "").lower() not in {"paid", "captured", "succeeded", "settled"}:
                continue
            if str(order.get("fulfillment") or "").lower() != "delivered":
                continue
            for item in order.get("items") or []:
                line = item or {}
                if p.productId in (line.get("productId"), line.get("product_id"), line.get("id")):
                    received = True
                    break
            if received:
                break
        if not received:
            raise HTTPException(403, "You can review this once a paid order has been delivered")
        if db.scalar(select(Review).where(Review.user_id == user.id, Review.product_id == p.productId)):
            raise HTTPException(409, "You have already reviewed this product")
        data = {**p.model_dump(), "id": "rev_" + uuid.uuid4().hex[:10], "date": iso(now()), "verified": True, "helpful": 0}
        db.add(Review(id=data["id"], user_id=user.id, product_id=p.productId, data=data))
        db.commit()
        return {"reviews": user_reviews(db, user.id)}


@app.patch("/account/reviews")
def update_review(p: ReviewPatchIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = db.get(Review, p.id)
        if not row or row.user_id != user.id:
            raise HTTPException(404, "That review is not on your account")
        row.data = {**row.data, **p.model_dump(exclude_none=True), "date": iso(now())}
        db.commit()
        return {"reviews": user_reviews(db, user.id)}


@app.delete("/account/reviews")
def delete_review(p: IdIn, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        user = require_user(db, session)
        row = db.get(Review, p.id)
        if row and row.user_id == user.id:
            db.delete(row)
            db.commit()
        return {"reviews": user_reviews(db, user.id)}


# ── Checkout ───────────────────────────────────────────────────────────────

SHIPPING_OPTIONS = [
    {"id": "standard", "label": "Standard delivery", "eta": "2-5 working days", "price": 6.5},
    {"id": "express", "label": "Express delivery", "eta": "1-2 working days", "price": 14.0},
]


@app.get("/shipping/options")
def shipping():
    with SessionLocal() as db:
        policy = commerce_policy(db)
        methods = [
            {"id": "card", "label": "Card", "detail": "Secure card payment"},
            {"id": "transfer", "label": "Bank transfer", "detail": "Confirmed before dispatch"},
        ]
        # A switched-off method disappears from checkout rather than failing at
        # the last step, which is where a customer is most likely to give up.
        methods = [m for m in methods if feature_state(db, f"payments.{m['id']}")]
    return {
        "options": SHIPPING_OPTIONS,
        "paymentMethods": methods,
        "freeShippingOver": policy["freeShippingOver"],
        "taxRate": policy["taxRate"],
        "currency": policy["currency"],
    }


@app.post("/checkout/quote")
def quote(p: CheckoutIn, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
          x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        user = require_user(db, session)
        cart = cart_for(db, user.id, p.cartId or x_cart)
        if cart and any(
            not (candidate := find_product(db, line["productId"])) or not marketplace_product_available(db, candidate)
            for line in cart.lines or []
        ):
            raise HTTPException(409, "A product in your cart is no longer available. Remove it before checkout.")
        payload = cart_payload(db, cart)
        if any(line.get("sectionUnavailable") for line in payload["lines"]):
            raise HTTPException(409, "A section offer in your cart has ended or changed. Review the basket before continuing.")
        option = next((o for o in SHIPPING_OPTIONS if o["id"] == p.shippingMethod), SHIPPING_OPTIONS[0])
        # The cart payload already resolved the policy, so the quote agrees with
        # what the shopper was shown rather than recomputing from constants.
        cost = 0.0 if payload["subtotal"] >= payload["freeShippingOver"] else option["price"]
        payload["shipping"] = cost
        payload["total"] = round(payload["subtotal"] + cost + payload["tax"], 2)
        return {
            "cart": payload, "groups": payload["merchants"], "address": None,
            "shippingOption": option,
            "totals": {"subtotal": payload["subtotal"], "shipping": cost, "tax": payload["tax"],
                       "total": payload["total"], "commission": 0, "itemCount": payload["count"]},
            "freeShippingOver": payload["freeShippingOver"],
            "currency": payload["currency"],
        }


@app.post("/checkout/place")
def place(p: CheckoutIn, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
          x_cart: Optional[str] = Header(None, alias="X-Ferix-Cart")):
    with SessionLocal() as db:
        # The switch is checked before anything about the basket, so a customer
        # with an empty or stale cart is told checkout is off rather than being
        # sent to fix a cart they were never going to be able to use.
        if not feature_state(db, "checkout"):
            raise HTTPException(503, "Checkout is switched off at the moment. Your basket is saved.")
        user = require_user(db, session)
        cart = cart_for(db, user.id, p.cartId or x_cart)
        if cart and any(
            not (candidate := find_product(db, line["productId"])) or not marketplace_product_available(db, candidate)
            for line in cart.lines or []
        ):
            raise HTTPException(409, "A product in your cart is no longer available. Remove it before checkout.")
        payload = cart_payload(db, cart)
        if any(line.get("sectionUnavailable") for line in payload["lines"]):
            raise HTTPException(409, "A section offer in your cart has ended or changed. Review the basket before continuing.")
        if not payload["lines"]:
            raise HTTPException(409, "Your cart is empty")
        # No payment-provider integration exists yet. Do not create an order,
        # claim a payment, or decrement inventory for an uncollected payment.
        raise HTTPException(503, "Checkout is not available yet because secure payment processing is not configured.")


# ── Mounted surfaces ───────────────────────────────────────────────────────

app.include_router(merchant_router.router)
app.include_router(admin_router.router)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=False)


@app.post("/auth/refresh")
def refresh_session(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Silently rotate a shopper's session.

    The new token INHERITS THE ORIGINAL EXPIRY, so refreshing while someone browses
    never extends how long a session lives - it only shrinks the window in which a
    stolen token is worth anything.
    """
    import secrets

    from core import aware

    with SessionLocal() as db:
        row = db.get(SessionToken, session) if session else None
        if not row:
            raise HTTPException(401, "That session has ended. Please sign in again.")

        if aware(row.expires_at) < now():
            db.delete(row)
            db.commit()
            raise HTTPException(401, "That session has ended. Please sign in again.")

        expires = row.expires_at
        user_id = row.user_id
        token = secrets.token_urlsafe(32)
        db.delete(row)
        db.add(SessionToken(token=token, user_id=user_id, expires_at=expires, last_seen_at=now()))
        db.commit()
        return {"token": token, "expiresAt": iso(expires)}


@app.get("/catalog/adverts")
def adverts(placement: Optional[str] = None):
    """Advertisements running right now, for the slots in a product list.

    Public on purpose: a shopper's page needs them and nothing here is private.
    An advert outside its dates simply does not come back, so a finished campaign
    disappears without anyone remembering to switch it off.
    """
    from core import rows_of

    with SessionLocal() as db:
        stamp = iso(now())
        running = []
        for row in rows_of(db, "advert"):
            if "active" in row and not row.get("active"):
                continue
            start = str(row.get("startsAt") or "")
            end = str(row.get("endsAt") or "")
            if (start and start > stamp) or (end and end < stamp):
                continue
            if placement and str(row.get("placement") or "") not in ("", placement, "both"):
                continue
            running.append(row)
        running.sort(key=lambda row: row.get("position", 0))
        return {"adverts": running, "count": len(running)}


@app.get("/catalog/page")
def catalogue_page(id: Optional[str] = None, type: Optional[str] = None):
    """A published storefront page, for the listing that renders it.

    The homepage already reads its own document. This is the same contract for
    every other page, so Explore can build itself from its sections instead of
    drawing its own layout and ignoring the CMS.
    """
    with SessionLocal() as db:
        document = db.get(ContentDocument, id) if id else None
        if document is None and type:
            document = db.scalar(select(ContentDocument).where(ContentDocument.document_type == type))
        if not document or document.owner_type != "platform" or document.status != "published":
            return {"page": None, "sections": [], "placements": {}}
        stored = sorted((document.data or {}).get("sections") or [],
                        key=lambda section: section.get("position", 0))
        # A section outside its own window is not on the shop at all. That is how
        # a Flash Sale closes as a whole when its end time passes, while each
        # product's own window only drops that product out.
        sections = [section for section in stored
                    if isinstance(section, dict) and section_is_live(section)]
        content = (document.data or {}).get("content") or {}
        items = [product for product in product_rows(db) if marketplace_product_available(db, product)]
        decorated = decorate(db, items)
        public_by_id = {item["id"]: item for item in public_products(db, decorated)}
        paid_units = paid_marketplace_product_units(db, days=30)
        units_by_window = _paid_units_by_window(db, sections, paid_units)
        sale = next((s for s in db.scalars(select(FlashSale)).all()
                     if sale_status(s) == "live" and feature_state(db, "promotions")), None)
        flash_ids = {
            item.product_id for item in db.scalars(
                select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)
            ).all()
        } if sale else set()
        assignable = {
            section.get("id") for section in sections
            if is_assignable_product_section(document, section)
        }
        placements: dict[str, list[dict]] = {}
        if assignable:
            current_time = now()
            rows = db.scalars(
                select(SectionPlacement).where(SectionPlacement.document_id == document.id)
            ).all()
            for row in sorted(rows, key=lambda item: (item.section_id, item.position, item.created_at)):
                if not placement_is_live(row, current_time):
                    continue
                if row.section_id not in assignable:
                    continue
                product = public_by_id.get(row.product_id)
                if product:
                    placements.setdefault(row.section_id, []).append(
                        apply_placement_overrides(product, row)
                    )
        sale_ends: dict[str, str] = {}
        for section in sections:
            # Automatic sections are resolved from the catalogue feed and must
            # remain renderable even though they are deliberately excluded from
            # the manual SectionPlacement destination set above.
            if selection_mode_of(section) == "automatic":
                # A section may name its own sale. Then it shows exactly that
                # sale's products, priced by that sale - which is what lets two
                # discount sections run side by side without showing the same
                # items or sharing a clock.
                sale_id = str(section.get("saleId") or "").strip()
                if sale_id:
                    rows = db.scalars(
                        select(FlashSaleItem).where(FlashSaleItem.sale_id == sale_id)
                    ).all()
                    picked = []
                    for item in sorted(rows, key=lambda r: (r.position or 0, r.id)):
                        product = public_by_id.get(item.product_id)
                        if not product:
                            continue
                        priced = dict(product)
                        if item.sale_price:
                            priced["compareAt"] = product.get("price") or 0
                            priced["price"] = item.sale_price
                            if item.discount_percent:
                                priced["discount"] = round(item.discount_percent)
                        picked.append(priced)
                    placements[section["id"]] = picked
                    # The section's clock is the sale's clock. Taking it from the
                    # record means extending the sale moves the countdown with it,
                    # instead of leaving a stale date on the page.
                    sale = db.get(FlashSale, sale_id)
                    if sale and sale.ends_at:
                        section["endsAt"] = iso(sale.ends_at)
                        sale_ends[sale_id] = section["endsAt"]
                    continue
                placements[section["id"]] = resolve_cms_product_source(
                    section, decorated, public_by_id, paid_units, flash_ids, units_by_window,
                )
        # The shop reads content.sections, which is its own copy; give it the
        # same clock the resolved section carries.
        # Straight from the sale records, so the field cannot be missed by the
        # resolver above: a section that points at a sale shows that sale's clock.
        sale_map = {
            row.id: iso(row.ends_at)
            for row in db.scalars(select(FlashSale)).all()
            if row.ends_at
        }
        for published in (content.get("sections") or []):
            sid = str(published.get("saleId") or "").strip()
            if sid and sid in sale_map:
                published["endsAt"] = sale_map[sid]
        return {
            "page": {"id": document.id, "title": document.title, "documentType": document.document_type},
            "sections": sections,
            "placements": placements,
            "content": content,
            # Explore's own controls — its heading, page size, sort and the four
            # bands it is built from. Sent for every page so the shop reads one
            # shape; only Explore uses it.
            "settings": (document.data or {}).get("settings") or {},
        }

# ── Public Seller Profile & Follow System ──────────────────────────────────

@app.get("/sellers/{merchant_id}")
def public_seller_profile(merchant_id: str):
    """Public Seller Profile: ONLY approved products for that merchant."""
    with SessionLocal() as db:
        merchant = find_merchant(db, merchant_id)
        if not is_public_store(merchant):
            raise HTTPException(404, "Seller not found")
        approved_products = [p for p in product_rows(db)
                             if is_seller_product(p, merchant["id"])
                             and marketplace_product_available(db, p)]
        return {
            "merchant": store_card(db, merchant),
            "products": public_products(db, decorate(db, approved_products)),
        }


# ── Public Catalog: strictly approved only ─────────────────────────────────

@app.get("/admin/cms/diagnostics")
def admin_cms_diagnostics(pageType: str = "marketplace_home",
                          session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Why each section of a platform page does or does not reach the shop.

    The storefront already computes this so it can explain its own output. The
    same answer is what an operator needs while composing a page, so it is
    exposed here instead of leaving them to guess why a saved section is absent.
    """
    from core import ContentDocument, require_permission, require_staff, visible_published_sections

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.scalar(select(ContentDocument).where(
            ContentDocument.owner_type == "platform",
            ContentDocument.document_type == pageType,
        ))
        return _section_diagnostics(db, document, visible_published_sections(document))
