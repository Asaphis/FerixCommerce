"""Platform console API: /admin/*

Matches WebPhase/admin/lib/api.ts, and adds the operating surface the console
needs next: catalogue, CMS, media, promotions, payments, payouts, roles, audit.
"""
from __future__ import annotations

from datetime import timedelta
import hashlib
import os
import re
import math
import secrets
from typing import Optional

from fastapi import APIRouter, Body, File, Form, Header, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy import select

from core import (
    AuditLog, ContentDocument, ContentVersion, ErrorLog, FeatureToggle, FlashSale, FlashSaleItem,
    Impersonation, LedgerEntry, PasswordReset, Refund,
    MediaAsset, MerchantProfileRequest, Order, Payout, ROLE_PERMISSIONS, SessionLocal, StaffSession, StaffUser, User,
    audit, brands as all_brands, collections as all_collections, categories as all_categories, find_merchant,
    find_product, iso, issue_staff_session, media_json, merchants as all_merchants,
    is_platform_product, is_seller_marketplace_product, is_seller_product, marketplace_product_available,
    is_assignable_product_section, CMS_PRODUCT_SOURCES,
    merchant_follower_count, merchant_review_summary, new_id, now, is_public_store,
    permissions_for, placeholder, product_owner_kind, products as all_products,
    find_category, put_row, drop_row, seller_catalog_products, seller_products,
    remove_media_blob, require_permission, require_staff, rows_of, storage_info,
    sync_pending_media, upload_media_blob, validate_media_upload, verify_password, hash_password, BOOTSTRAP_SECRET,
    marketplace_brand, commerce_policy, DEFAULT_COMMERCE_POLICY,
    all_toggles, feature_state, FEATURE_TOGGLES, public_user, aware, SessionToken,
)

# The plans an operator may put an account on. Anything else is rejected rather
# than stored, so the column cannot fill up with typos.
PLANS = {"free", "plus", "premium", "business"}
from seed import seed_platform_pages

# The section contract. The CMS writes sections through it, so a section saved
# here means the same thing to the storefront and to the product forms.
from cms_sections import (ALL_SOURCES, is_safe_media_url, AUTOMATIC_SOURCES, FAMILY_PAGE_KINDS, FLASH_SALE_DEFAULTS,
                          LEGACY_SOURCES, PALETTE, PRESENTATIONS, PRODUCT_CONFIG_PRESETS, SECTION_FIELDS,
                          SELECTION_MODES, family_of, normalize_section, canonicalize_sections, palette_for,
                          is_safe_css_color, presentation_of, product_config_schema, validate_section)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/bootstrap")
def bootstrap(payload: BootstrapIn):
    """Create exactly one owner from the deployment-injected one-time secret."""
    if not BOOTSTRAP_SECRET or not secrets.compare_digest(payload.secret, BOOTSTRAP_SECRET):
        raise HTTPException(403, "Bootstrap is not available")
    if len(payload.password) < 12:
        raise HTTPException(422, "Bootstrap password must be at least 12 characters")
    with SessionLocal() as db:
        if db.scalar(select(StaffUser.id).limit(1)):
            raise HTTPException(409, "Privileged bootstrap has already been completed")
        email = payload.email.strip().lower()
        row = StaffUser(id=new_id("stf"), subject_type="admin", subject_id="platform",
                        name=payload.name.strip(), email=email, password_hash=hash_password(payload.password),
                        role="owner", permissions=permissions_for("owner"))
        db.add(row)
        audit(db, "system", "bootstrap", "bootstrap.consume", email, "Initial owner created")
        db.commit()
        return {"ok": True, "email": email, "message": "Bootstrap completed; the secret cannot be reused."}

DEFAULT_SETTINGS = {
    "platformName": "Ferixas",
    "supportEmail": "help@ferixas.com",
    "defaultCommissionPct": 10.0,
    "currency": "USD",
    "marketplaceEnabled": True,
    "newMerchantsNeedReview": True,
    "payoutCadence": "Monthly",
    # Seeded from the stored policy so the form shows what is actually in force,
    # not a constant that the panel can no longer influence.
    "taxRatePct": DEFAULT_COMMERCE_POLICY["taxRatePct"],
    "freeShippingOver": DEFAULT_COMMERCE_POLICY["freeShippingOver"],
}


# ── Payloads ───────────────────────────────────────────────────────────────

class LoginIn(BaseModel):
    email: str
    password: str


class BootstrapIn(BaseModel):
    secret: str
    name: str
    email: str
    password: str


class MerchantPatch(BaseModel):
    model_config = {"extra": "forbid"}
    id: str
    status: Optional[str] = None
    plan: Optional[str] = None
    commissionPct: Optional[float] = None
    marketplaceEnabled: Optional[bool] = None
    verified: Optional[bool] = None


class MerchantProfileDecisionIn(BaseModel):
    id: str
    decision: str
    note: Optional[str] = None


class SettingsPatch(BaseModel):
    platformName: Optional[str] = None
    supportEmail: Optional[str] = None
    defaultCommissionPct: Optional[float] = None
    currency: Optional[str] = None
    marketplaceEnabled: Optional[bool] = None
    newMerchantsNeedReview: Optional[bool] = None
    payoutCadence: Optional[str] = None
    taxRatePct: Optional[float] = None
    freeShippingOver: Optional[float] = None


class ProductPatch(BaseModel):
    id: Optional[str] = None
    slug: Optional[str] = None
    title: Optional[str] = None
    category: Optional[str] = None
    brand: Optional[str] = None
    description: Optional[str] = None
    price: Optional[float] = None
    compareAt: Optional[float] = None
    stock: Optional[int] = None
    lowStockAt: Optional[int] = None
    sku: Optional[str] = None
    status: Optional[str] = None
    featured: Optional[bool] = None
    store: Optional[bool] = None
    marketplace: Optional[bool] = None
    images: Optional[list[str]] = None
    bullets: Optional[list[str]] = None
    variants: Optional[list[dict]] = None
    collections: Optional[list[str]] = None
    tags: Optional[list[str]] = None
    seoTitle: Optional[str] = None
    seoDescription: Optional[str] = None
    shipping_amount: Optional[float] = None
    estimated_delivery_days: Optional[int] = None
    package_weight: Optional[float] = None
    package_dimensions: Optional[str] = None
    shipping_origin: Optional[str] = None


class SellerProductPatch(BaseModel):
    model_config = {"extra": "forbid"}
    merchantId: str
    productId: str
    title: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    price: Optional[float] = None
    compareAt: Optional[float] = None
    stock: Optional[int] = None
    sku: Optional[str] = None
    images: Optional[list[str]] = None
    collections: Optional[list[str]] = None
    tags: Optional[list[str]] = None
    featured: Optional[bool] = None
    marketplace: Optional[bool] = None


class SellerProductRef(BaseModel):
    merchantId: str
    productId: str


class CategoryIn(BaseModel):
    slug: Optional[str] = None
    name: Optional[str] = None
    blurb: Optional[str] = None
    glyph: Optional[str] = None
    image: Optional[str] = None
    showInNav: Optional[bool] = None
    showAsTile: Optional[bool] = None
    showAsText: Optional[bool] = None
    visible: Optional[bool] = None
    position: Optional[int] = None


class CollectionIn(BaseModel):
    slug: Optional[str] = None
    name: Optional[str] = None
    blurb: Optional[str] = None
    image: Optional[str] = None
    visible: Optional[bool] = None
    position: Optional[int] = None


class BannerIn(BaseModel):
    id: Optional[str] = None
    kind: Optional[str] = None
    eyebrow: Optional[str] = None
    headline: Optional[str] = None
    body: Optional[str] = None
    ctaLabel: Optional[str] = None
    ctaHref: Optional[str] = None
    secondaryLabel: Optional[str] = None
    secondaryHref: Optional[str] = None
    mediaUrl: Optional[str] = None
    image: Optional[str] = None
    videoUrl: Optional[str] = None
    showText: Optional[bool] = None
    accent: Optional[str] = None
    audience: Optional[str] = None
    active: Optional[bool] = None
    order: Optional[int] = None


class MediaIn(BaseModel):
    url: str
    kind: str = "image"
    alt: str = ""
    folder: str = "platform"
    publicId: str = ""
    width: int = 0
    height: int = 0
    label: str = ""
    tags: list = []
    originPage: str = ""
    originSection: str = ""


class BrandCreate(BaseModel):
    name: str
    slug: str
    description: str = ""
    imageUrl: str = ""
    featured: bool = False
    visible: bool = True
    position: int = 0


class BrandPatch(BaseModel):
    id: str
    name: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    imageUrl: Optional[str] = None
    featured: Optional[bool] = None
    visible: Optional[bool] = None
    position: Optional[int] = None


class DocumentIn(BaseModel):
    id: str
    title: Optional[str] = None
    status: Optional[str] = None
    data: Optional[dict] = None
    note: Optional[str] = None
    expectedVersion: Optional[int] = None


class PromotionIn(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    headline: Optional[str] = None
    bannerUrl: Optional[str] = None
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None
    status: Optional[str] = None
    items: Optional[list[dict]] = None


class StaffIn(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    subjectType: Optional[str] = "admin"
    subjectId: Optional[str] = "platform"
    permissions: Optional[list[str]] = None
    password: Optional[str] = None


class PayoutPatch(BaseModel):
    id: str
    status: Optional[str] = None


# ── Helpers ────────────────────────────────────────────────────────────────

def _settings(db) -> dict:
    rows = rows_of(db, "setting")
    stored = rows[0] if rows else {}
    return {**DEFAULT_SETTINGS, **stored}


def _save_settings(db, data: dict) -> dict:
    put_row(db, "setting", "platform", data)
    return data


def _date(value) -> str:
    return str(value)[:10]


def _days_between(a: str) -> int:
    from datetime import date
    try:
        return (now().date() - date.fromisoformat(_date(a))).days
    except Exception:
        return 999


def parse(value, fallback=None):
    """A stored timestamp as an aware datetime, or the fallback.

    This used to be declared inside one promotion handler, which left the
    placement endpoints calling a name that did not exist at their scope.
    """
    from datetime import datetime as _datetime, timezone as _timezone
    if not value:
        return fallback
    try:
        parsed = _datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return fallback
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=_timezone.utc)


def brand_ink(colour: str) -> str:
    """White lettering on a dark card, near-black on a light one."""
    from brand_colour import readable_ink
    return readable_ink(colour)


def _brand_colour_safe(logo: str) -> dict:
    """Read a logo's colour, never letting a bad file break a save."""
    from brand_colour import palette_for_logo
    from core import MEDIA_ROOT, UPLOAD_ROOT
    try:
        return palette_for_logo(logo, [MEDIA_ROOT, UPLOAD_ROOT]) or {}
    except Exception:
        return {}


def _brand_fields(data: dict, existing: Optional[dict] = None) -> dict:
    """Normalize and validate the stable cross-surface brand contract."""
    current = existing or {}
    name = str(data.get("name", current.get("name", ""))).strip()
    slug = str(data.get("slug", current.get("slug", ""))).strip().lower()
    description = str(data.get("description", current.get("description", "")) or "").strip()
    image_url = str(data.get("imageUrl", current.get("imageUrl", "")) or "").strip()
    if not 1 <= len(name) <= 120:
        raise HTTPException(422, "Brand name must be between 1 and 120 characters")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or len(slug) > 80:
        raise HTTPException(422, "Brand slug must be lowercase kebab-case and at most 80 characters")
    if len(description) > 500:
        raise HTTPException(422, "Brand description must be at most 500 characters")
    if len(image_url) > 2048 or not is_safe_media_url(image_url):
        raise HTTPException(422, "Brand imageUrl must be a relative path or http(s) URL under 2048 characters")
    position = data.get("position", current.get("position", 0))
    if not isinstance(position, int) or position < 0 or position > 100000:
        raise HTTPException(422, "Brand position must be between 0 and 100000")
    logo = str(data.get("logo", current.get("logo", "")) or "").strip()
    if len(logo) > 2048 or (logo and not is_safe_media_url(logo)):
        raise HTTPException(422, "Brand logo must be a relative path or http(s) URL under 2048 characters")

    # The card draws the brand in its own colour. Unless someone has set one by
    # hand, it is read from the logo, so uploading a mark gives the brand its
    # colour without another field to fill.
    brand_colour = _brand_colour_safe(logo)
    colours = {
        "brandColor": brand_colour.get("brandColor", current.get("brandColor", "")),
        "brandInk": brand_colour.get("brandInk", current.get("brandInk", "")),
        "brandCard": brand_colour.get("brandCard", current.get("brandCard", "")),
        "brandPlate": brand_colour.get("brandPlate", current.get("brandPlate", False)),
    }
    if str(data.get("brandColor", "") or "").strip():
        colours["brandColor"] = str(data["brandColor"]).strip()
        colours["brandCard"] = colours["brandColor"]
        colours["brandInk"] = brand_ink(colours["brandColor"])

    return {
        **current,
        **colours,
        "id": str(data.get("id", current.get("id", ""))),
        "name": name, "slug": slug, "description": description, "logo": logo,
        "imageUrl": image_url, "featured": bool(data.get("featured", current.get("featured", False))),
        "visible": bool(data.get("visible", current.get("visible", True))), "position": position,
    }


def _brand_by_id(db, value: str) -> Optional[dict]:
    return next((b for b in rows_of(db, "brand") if b.get("id") == value or b.get("slug") == value), None)


def _assert_unique_brand_slug(db, slug: str, brand_id: Optional[str] = None) -> None:
    duplicate = next((b for b in rows_of(db, "brand") if b.get("slug") == slug and b.get("id") != brand_id), None)
    if duplicate:
        raise HTTPException(409, "A brand with that slug already exists")


PAID_PAYMENT_STATES = {"paid", "captured", "succeeded", "settled"}


def _order_data(value) -> dict:
    return value if isinstance(value, dict) else {}


def _order_items(data: dict) -> list[dict]:
    data = _order_data(data)
    raw = data.get("items")
    return [item for item in raw if isinstance(item, dict)] if isinstance(raw, list) else []


def _is_seller_marketplace_order(row: Order, merchant_id: str) -> bool:
    data = _order_data(row.data)
    return str(data.get("channel") or "").lower() == "marketplace" and any(
        item.get("merchantId") == merchant_id for item in _order_items(data)
    )


def _seller_gmv(items: list[dict], merchant_id: str) -> float:
    total = 0.0
    for item in items:
        if item.get("merchantId") != merchant_id:
            continue
        try:
            total += max(0.0, float(item.get("price") or 0)) * max(0, int(item.get("qty") or 0))
        except (TypeError, ValueError):
            continue
    return round(total, 2)


def _order_row(db, row: Order) -> dict:
    data = _order_data(row.data)
    user = db.get(User, row.user_id)
    items = _order_items(data)
    first_item = items[0] if items else {}
    merchant = find_merchant(db, str(first_item.get("merchantId") or "")) or {}
    payment = str(data.get("payment") or "pending").lower()
    channel = str(data.get("channel") or "unknown").lower()
    address = data.get("address") if isinstance(data.get("address"), dict) else {}
    fulfillment = str(data.get("fulfillment") or "processing").lower()
    commission = 0.0
    if payment in PAID_PAYMENT_STATES and channel == "marketplace":
        for item in items:
            owner = find_merchant(db, str(item.get("merchantId") or "")) or {}
            try:
                rate = float(owner.get("commissionPct", DEFAULT_SETTINGS["defaultCommissionPct"]))
                commission += float(item.get("price") or 0) * int(item.get("qty") or 0) * rate / 100
            except (TypeError, ValueError):
                continue
    return {
        "id": data.get("id", row.id), "number": data.get("number", row.id),
        "placedAt": data.get("placedAt", iso(row.placed_at)),
        "channel": channel,
        "customer": {
            "id": row.user_id, "name": (user.name if user else "Guest"),
            "email": (user.email if user else ""), "phone": (user.phone if user else ""),
            "location": address.get("country", "—"),
        },
        "items": items,
        "subtotal": data.get("subtotal", 0), "shipping": data.get("shipping", 0),
        "tax": data.get("tax", 0), "total": data.get("total", 0),
        "commission": round(commission, 2),
        "payment": payment,
        "fulfillment": fulfillment,
        "carrier": data.get("carrier"), "tracking": data.get("tracking"),
        "merchantId": merchant.get("id", ""), "merchantName": merchant.get("name", "Ferixas"),
        "merchantSlug": merchant.get("slug", ""),
    }


def _order_product_units(orders: list[dict], days: Optional[int] = None, merchant_id: Optional[str] = None) -> dict[str, int]:
    """Aggregate real non-cancelled order quantities; legacy demo metadata is not sales."""
    counts: dict[str, int] = {}
    for order in orders:
        if order.get("channel") != "marketplace":
            continue
        if order.get("payment") not in PAID_PAYMENT_STATES or order.get("fulfillment") == "cancelled":
            continue
        if days is not None and _days_between(order.get("placedAt", "")) >= days:
            continue
        for item in _order_items(order):
            if merchant_id and item.get("merchantId") != merchant_id:
                continue
            product_id = str(item.get("productId", ""))
            if not product_id:
                continue
            try:
                quantity = max(0, int(item.get("qty", 0)))
            except (TypeError, ValueError):
                quantity = 0
            counts[product_id] = counts.get(product_id, 0) + quantity
    return counts


def _merchant_row(db, merchant: dict) -> dict:
    owned = seller_catalog_products(db, merchant["id"])
    orders = [_order_row(db, r) for r in db.scalars(select(Order)).all()
              if _is_seller_marketplace_order(r, merchant["id"])]
    paid_marketplace = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                        and o.get("channel") == "marketplace" and o.get("fulfillment") != "cancelled"]
    seller_lines = [item for order in paid_marketplace for item in _order_items(order)
                    if item.get("merchantId") == merchant["id"]]
    gmv = _seller_gmv(seller_lines, merchant["id"])
    try:
        rate = float(merchant.get("commissionPct", DEFAULT_SETTINGS["defaultCommissionPct"]))
    except (TypeError, ValueError):
        rate = DEFAULT_SETTINGS["defaultCommissionPct"]
    commission = round(gmv * rate / 100, 2)
    reviews = merchant_review_summary(db, merchant["id"])
    raw_brand = merchant.get("brand")
    brand_data = raw_brand if isinstance(raw_brand, dict) else {}
    brand = {
        "template": str(brand_data.get("template") or "FERIXAS"),
        "canvas": str(brand_data.get("canvas") or "#fbf8f2"),
        "surface": str(brand_data.get("surface") or "#ffffff"),
        "ink": str(brand_data.get("ink") or "#17242e"),
        "muted": str(brand_data.get("muted") or "#6c7882"),
        "accent": str(brand_data.get("accent") or marketplace_brand()["accent"]),
        "accentInk": str(brand_data.get("accentInk") or "#ffffff"),
    }
    return {
        "id": merchant["id"], "slug": merchant["slug"], "name": merchant["name"],
        "tagline": merchant.get("tagline", ""), "location": merchant.get("location", ""),
        "rating": reviews["rating"], "reviewCount": reviews["reviewCount"],
        "followers": merchant_follower_count(db, merchant["id"]), "verified": merchant.get("verified", False),
        "brand": brand, "domain": merchant.get("domain", ""),
        "customDomain": merchant.get("customDomain"), "plan": merchant.get("plan", "Starter"),
        "since": merchant.get("since", ""), "status": merchant.get("status", "active"),
        "commissionPct": merchant.get("commissionPct", 10),
        "productCount": len(owned),
        "marketplaceListings": sum(
            p.get("status") == "approved" and isinstance(p.get("channels"), dict)
            and p["channels"].get("marketplace") is True for p in owned
        ),
        "gmv": gmv, "commission": commission, "orders": len(paid_marketplace),
        "template": brand["template"],
    }


def _user_row(db, user: User) -> dict:
    orders = [_order_row(db, r) for r in db.scalars(select(Order).where(Order.user_id == user.id)).all()]
    orders = [o for o in orders if o.get("channel") == "marketplace"
              and o.get("payment") in PAID_PAYMENT_STATES and o.get("fulfillment") != "cancelled"]
    spent = round(sum(o["total"] for o in orders), 2)
    last = max((o["placedAt"] for o in orders), default=None)
    return {
        "id": user.id, "name": user.name, "email": user.email, "phone": user.phone,
        "initials": "".join(p[0].upper() for p in user.name.split()[:2]) or "F",
        # Signup date and last login are the two things support asks for first.
        "createdAt": iso(user.created_at),
        "lastLoginAt": iso(user.last_login_at) if getattr(user, "last_login_at", None) else None,
        "plan": getattr(user, "plan", "free") or "free",
        "blocked": bool(getattr(user, "is_blocked", False)),
        "blockedReason": getattr(user, "blocked_reason", "") or "",
        "location": (user.settings or {}).get("location", "—"),
        "orders": len(orders), "spent": spent,
        "averageOrder": round(spent / len(orders), 2) if orders else 0.0,
        "addresses": 0, "reviews": 0, "saved": 0,
        "segment": "vip" if spent > 600 else ("returning" if len(orders) > 1 else "new"),
        "lastOrderAt": last,
    }


def _sale_json(db, sale: FlashSale) -> dict:
    items = db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()
    return {
        "id": sale.id, "name": sale.name, "headline": sale.headline,
        "bannerUrl": sale.banner_url, "startsAt": iso(sale.starts_at), "endsAt": iso(sale.ends_at),
        "status": sale.status, "ownerType": sale.owner_type, "ownerId": sale.owner_id,
        "items": [{
            "id": i.id, "productId": i.product_id, "merchantId": i.merchant_id,
            "salePrice": i.sale_price, "quantityLimit": i.quantity_limit,
            "soldQuantity": i.sold_quantity,
            "label": i.label or "", "discountPercent": i.discount_percent or 0,
            "startsAt": iso(i.starts_at) if i.starts_at else "",
            "endsAt": iso(i.ends_at) if i.ends_at else "",
            "position": i.position or 0, "featured": bool(i.featured),
            "title": (find_product(db, i.product_id) or {}).get("title", i.product_id),
            "price": (find_product(db, i.product_id) or {}).get("price", 0),
            "image": (find_product(db, i.product_id) or {}).get("image", ""),
        } for i in sorted(items, key=lambda r: (r.position or 0, r.id))],
    }


# ── Session ────────────────────────────────────────────────────────────────

@router.post("/login")
def login(payload: LoginIn):
    with SessionLocal() as db:
        email = payload.email.strip().lower()
        staff = db.scalar(select(StaffUser).where(StaffUser.email == email, StaffUser.subject_type == "admin"))
        if not staff or not verify_password(payload.password, staff.password_hash):
            raise HTTPException(401, "Those credentials do not match an operator account")
        # A correct password is not the same as permission. An account created
        # without a role, or had one withdrawn, holds no permissions at all - and
        # must be told so rather than signed in to an empty console.
        # The role's definition is authoritative. Permissions are stored on the row,
        # so changing a role in the code would otherwise leave every existing account
        # holding the permissions it was created with - an administrator would keep
        # reaching a destination the role no longer grants.
        from core import ROLE_PERMISSIONS, permissions_for

        if staff.role in ROLE_PERMISSIONS:
            fresh = permissions_for(staff.role)
            if list(staff.permissions or []) != fresh:
                staff.permissions = fresh
                db.commit()

        if not (staff.permissions or []):
            raise HTTPException(403, "That account has no access. Ask an owner to grant it a role.")
        token = issue_staff_session(db, staff)
        audit(db, "admin", staff.email, "session.login", "platform", staff.role)
        db.commit()
        return {"token": token, "admin": {"email": staff.email, "platformName": _settings(db)["platformName"], "role": staff.role, "permissions": staff.permissions}}


@router.post("/logout")
def logout(session: Optional[str] = Body(None), x_session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    token = session or x_session
    if token:
        with SessionLocal() as db:
            row = db.get(StaffSession, token)
            if row:
                db.delete(row)
                db.commit()
    return {"ok": True}


@router.get("/me")
def me(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        return {"admin": {"email": staff.email, "platformName": _settings(db)["platformName"], "role": staff.role, "permissions": staff.permissions}}


# ── Overview ───────────────────────────────────────────────────────────────

@router.get("/overview")
def overview(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "analytics.view")
        merchants = [_merchant_row(db, m) for m in all_merchants(db)]
        orders = [_order_row(db, r) for r in db.scalars(select(Order).order_by(Order.placed_at.desc())).all()
                  if str((r.data or {}).get("channel") or "").lower() == "marketplace"]
        paid_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                       and o.get("fulfillment") != "cancelled"]
        users = db.scalars(select(User)).all()
        products = all_products(db)
        official_products = [p for p in products if is_platform_product(p)]
        marketplace_listings = [p for p in products if marketplace_product_available(db, p)]
        sold_units = _order_product_units(paid_orders)

        gmv = round(sum(o["total"] for o in paid_orders), 2)
        commission = round(sum(o["commission"] for o in paid_orders), 2)
        statuses: dict[str, int] = {}
        for order in orders:
            statuses[order["fulfillment"]] = statuses.get(order["fulfillment"], 0) + 1

        def window(days: int) -> dict:
            rows = [o for o in paid_orders if _days_between(o["placedAt"]) < days]
            return {"gmv": round(sum(o["total"] for o in rows), 2),
                    "commission": round(sum(o["commission"] for o in rows), 2), "orders": len(rows)}

        return {
            "settings": _settings(db),
            "totals": {
                "gmv": gmv, "commission": commission, "merchantNet": round(gmv - commission, 2),
                "orders": len(orders),
                "averageOrder": round(gmv / len(paid_orders), 2) if paid_orders else 0.0,
                "deliveredRate": round((sum(o["fulfillment"] == "delivered" for o in paid_orders) / len(paid_orders) * 100) if paid_orders else 0, 1),
                "merchants": len(merchants),
                "activeMerchants": sum(m["status"] == "active" for m in merchants),
                "reviewMerchants": sum(m["status"] == "review" for m in merchants),
                "suspendedMerchants": sum(m["status"] == "suspended" for m in merchants),
                "products": len(official_products),
                "marketplaceListings": len(marketplace_listings),
                "soldUnits": sum(sold_units.values()),
            },
            "windows": {"today": window(1), "week": window(7), "month": window(30)},
            "channels": {"marketplace": gmv},
            "statuses": statuses,
            "topMerchants": sorted(
                [{"id": m["id"], "name": m["name"], "slug": m["slug"], "gmv": m["gmv"], "orders": m["orders"]} for m in merchants],
                key=lambda m: -m["gmv"])[:6],
            "needsAttention": [m for m in merchants if m["status"] != "active"][:6],
            "recentOrders": orders[:8],
            "registeredUsers": len(users),
        }


# ── Merchants ──────────────────────────────────────────────────────────────

@router.get("/merchants")
def merchants(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
              search: Optional[str] = None, status: Optional[str] = None, plan: Optional[str] = None):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")

        require_permission(staff, "merchant.view")
        rows = [_merchant_row(db, m) for m in all_merchants(db)]
        counts: dict[str, int] = {"all": len(rows)}
        for row in rows:
            counts[row["status"]] = counts.get(row["status"], 0) + 1
        filtered = rows
        if search:
            q = search.lower()
            filtered = [m for m in filtered if q in m["name"].lower() or q in m["location"].lower()]
        if status and status != "all":
            filtered = [m for m in filtered if m["status"] == status]
        if plan and plan != "all":
            filtered = [m for m in filtered if m["plan"] == plan]
        return {"merchants": filtered, "total": len(filtered), "counts": counts,
                "plans": sorted({m["plan"] for m in rows})}


@router.get("/merchant")
def merchant(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.view")
        found = find_merchant(db, id)
        if not found:
            raise HTTPException(404, "Merchant not found")
        row = _merchant_row(db, found)
        orders = [_order_row(db, r) for r in db.scalars(select(Order)).all()
                  if _is_seller_marketplace_order(r, found["id"])]
        paid_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                       and o.get("fulfillment") != "cancelled"]
        owned = seller_catalog_products(db, found["id"])
        sold30 = _order_product_units(orders, days=30, merchant_id=found["id"])
        statuses: dict[str, int] = {}
        for order in orders:
            statuses[order["fulfillment"]] = statuses.get(order["fulfillment"], 0) + 1
        recent_paid = [o for o in paid_orders if _days_between(o["placedAt"]) < 30]
        revenue30 = round(sum(_seller_gmv(_order_items(o), found["id"]) for o in recent_paid), 2)
        try:
            seller_rate = float(found.get("commissionPct", DEFAULT_SETTINGS["defaultCommissionPct"]))
        except (TypeError, ValueError):
            seller_rate = DEFAULT_SETTINGS["defaultCommissionPct"]
        commission30 = round(revenue30 * seller_rate / 100, 2)
        for order in orders:
            seller_gross = _seller_gmv(_order_items(order), found["id"])
            order["sellerGross"] = seller_gross
            commissionable = order.get("payment") in PAID_PAYMENT_STATES and order.get("fulfillment") != "cancelled"
            order["sellerCommission"] = round(seller_gross * seller_rate / 100, 2) if commissionable else 0.0
        return {
            "merchant": {**row,
                         "responseRate": found.get("responseRate") if found.get("responseRateVerified") else None,
                         "fulfilmentRate": found.get("fulfilmentRate") if found.get("fulfilmentRateVerified") else None,
                         "marketplaceEnabled": found.get("marketplaceEnabled", True)},
            "about": found.get("about", ""),
            "profile": {key: found.get(key, "") for key in (
                "name", "tagline", "about", "location", "logo", "businessName", "businessEmail", "businessPhone",
                "addressLine1", "addressLine2", "city", "region", "postalCode", "country", "website",
                "showBusinessEmail", "showPhone",
            )},
            "summary": {
                "revenueTotal": row["gmv"],
                "revenue30d": revenue30,
                "ordersTotal": len(paid_orders),
                "commission30d": commission30,
                "averageOrder": round(row["gmv"] / len(paid_orders), 2) if paid_orders else 0.0,
            },
            "statuses": statuses,
            "catalog": [{"id": p["id"], "slug": p["slug"], "title": p.get("title", "Untitled listing"),
                         "sku": p.get("sku", ""), "price": p.get("price", 0),
                         "compareAt": p.get("compareAt"), "stock": p.get("stock", 0),
                         "status": p.get("status", "draft"), "description": p.get("description", ""),
                         "category": p.get("category", ""), "channels": p.get("channels") if isinstance(p.get("channels"), dict) else {},
                         "images": p.get("images") if isinstance(p.get("images"), list) else [],
                         "collections": p.get("collections") if isinstance(p.get("collections"), list) else [],
                         "tags": p.get("tags") if isinstance(p.get("tags"), list) else [],
                         "featured": bool(p.get("featured")),
                         "adminRemoved": isinstance(p.get("adminRemoval"), dict),
                         "sold30d": sold30.get(p["id"], 0)} for p in owned],
            "orders": orders[:12],
            "commissionEarned": row["commission"],
        }


@router.patch("/merchant")
def update_merchant(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: MerchantPatch = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        found = find_merchant(db, payload.id)
        if not found:
            raise HTTPException(404, "Merchant not found")
        if payload.status is not None and payload.status not in {"active", "review", "suspended"}:
            raise HTTPException(422, "Seller status must be active, review, or suspended")
        if payload.commissionPct is not None and not 0 <= payload.commissionPct <= 100:
            raise HTTPException(422, "Commission must be between 0 and 100 percent")
        updated = dict(found)
        for field in ("status", "plan", "commissionPct", "marketplaceEnabled", "verified"):
            value = getattr(payload, field)
            if value is not None:
                updated[field] = value
        put_row(db, "merchant", found["slug"], updated)
        audit(db, "admin", staff.email, "merchant.update", found["slug"], f"status={updated.get('status')}")
        db.commit()
        return {"merchant": _merchant_row(db, updated)}


@router.patch("/merchant/product")
def update_merchant_product(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    payload: SellerProductPatch = Body(...),
):
    """Manage one seller-owned Ferixas listing; this route cannot edit platform inventory."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        merchant = find_merchant(db, payload.merchantId)
        product = find_product(db, payload.productId)
        if not merchant or not product or not is_seller_product(product, merchant["id"]):
            raise HTTPException(404, "Seller listing not found")
        if product.get("status") == "archived":
            raise HTTPException(409, "Restore this archived listing before editing it")
        if product.get("status") != "approved":
            raise HTTPException(409, "Pending and unapproved listings must be handled in the Review queue")

        updates = payload.model_dump(exclude={"merchantId", "productId"}, exclude_unset=True)
        if not updates:
            return {"product": product}
        if "title" in updates:
            title = str(updates["title"] or "").strip()
            if not 2 <= len(title) <= 180:
                raise HTTPException(422, "Product title must be between 2 and 180 characters")
            updates["title"] = title
        if "category" in updates:
            category = str(updates["category"] or "").strip()
            if not category or not find_category(db, category):
                raise HTTPException(422, "Choose a category managed by Ferixas")
            updates["category"] = category
        if "description" in updates:
            description = str(updates["description"] or "").strip()
            if len(description) > 5000:
                raise HTTPException(422, "Product description cannot exceed 5000 characters")
            updates["description"] = description
        for field in ("price", "compareAt"):
            if field in updates and updates[field] is not None and updates[field] < 0:
                raise HTTPException(422, f"{field} cannot be negative")
        if "stock" in updates and (updates["stock"] is None or not 0 <= updates["stock"] <= 100_000_000):
            raise HTTPException(422, "Stock must be between 0 and 100,000,000")
        if "sku" in updates:
            updates["sku"] = str(updates["sku"] or "").strip()[:120]
        if "images" in updates:
            images = updates["images"] or []
            if len(images) > 20 or any(not isinstance(url, str) or len(url) > 2048
                                       or not (url.startswith("/") or url.startswith("https://")
                                               or url.startswith("http://")) for url in images):
                raise HTTPException(422, "Use up to 20 relative or http(s) image URLs")
            updates["images"] = images
        for field in ("tags", "collections"):
            if field in updates:
                values = updates[field] or []
                if len(values) > 60 or any(not isinstance(value, str) or len(value) > 120 for value in values):
                    raise HTTPException(422, f"{field} must contain at most 60 values of 120 characters each")
                updates[field] = list(dict.fromkeys(value.strip() for value in values if value.strip()))

        channels = dict(product.get("channels")) if isinstance(product.get("channels"), dict) else {}
        if "marketplace" in updates:
            requested_marketplace = bool(updates.pop("marketplace"))
            if requested_marketplace and product.get("status") != "approved":
                raise HTTPException(409, "Only approved listings can be made visible in the marketplace")
            channels["marketplace"] = requested_marketplace
        if not channels.get("marketplace"):
            updates["featured"] = False

        updated = dict(product)
        updated.update(updates)
        updated["channels"] = channels
        updated["updatedAt"] = iso(now())
        put_row(db, "product", product["slug"], updated)
        audit(db, "admin", staff.email, "merchant.product.update", product["slug"],
              ",".join(sorted(updates.keys()) + (["marketplace"] if "marketplace" in payload.model_fields_set else [])))
        db.commit()
        return {"product": updated}


@router.delete("/merchant/product")
def remove_merchant_product(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    payload: SellerProductRef = Body(...),
):
    """Remove an unreferenced listing; archive listings with history to preserve records."""
    from core import Cart, Review, SectionPlacement, Wishlist

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        merchant = find_merchant(db, payload.merchantId)
        product = find_product(db, payload.productId)
        if not merchant or not product or not is_seller_product(product, merchant["id"]):
            raise HTTPException(404, "Seller listing not found")
        product_id = str(product["id"])
        has_order = any(
            item.get("productId") == product_id
            for order in db.scalars(select(Order)).all()
            for item in _order_items(order.data or {})
        )
        has_review = db.scalar(select(Review.id).where(Review.product_id == product_id).limit(1)) is not None
        has_placement = db.scalar(select(SectionPlacement.id).where(SectionPlacement.product_id == product_id).limit(1)) is not None
        has_sale = db.scalar(select(FlashSaleItem.id).where(FlashSaleItem.product_id == product_id).limit(1)) is not None
        preserve_history = has_order or has_review or has_placement or has_sale

        if preserve_history:
            updated = dict(product)
            current_channels = product.get("channels") if isinstance(product.get("channels"), dict) else {}
            updated["adminRemoval"] = {
                "status": product.get("status", "draft"),
                "marketplace": bool(current_channels.get("marketplace")),
                "featured": bool(product.get("featured")),
                "removedAt": iso(now()),
            }
            updated["status"] = "archived"
            updated["featured"] = False
            updated["channels"] = {**current_channels, "marketplace": False}
            updated["updatedAt"] = iso(now())
            put_row(db, "product", product["slug"], updated)
            audit(db, "admin", staff.email, "merchant.product.archive", product["slug"], "history retained")
            db.commit()
            return {"removed": product_id, "archived": True, "message": "Listing archived to preserve order or review history."}

        for cart in db.scalars(select(Cart)).all():
            lines = cart.lines if isinstance(cart.lines, list) else []
            cart.lines = [line for line in lines if not isinstance(line, dict) or line.get("productId") != product_id]
        for wishlist in db.scalars(select(Wishlist)).all():
            ids = wishlist.product_ids if isinstance(wishlist.product_ids, list) else []
            wishlist.product_ids = [value for value in ids if value != product_id]
        drop_row(db, "product", product["slug"])
        audit(db, "admin", staff.email, "merchant.product.delete", product["slug"], "no historical references")
        db.commit()
        return {"removed": product_id, "archived": False, "message": "Listing permanently removed; no order or review history existed."}


@router.post("/merchant/product/restore")
def restore_merchant_product(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    payload: SellerProductRef = Body(...),
):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        merchant = find_merchant(db, payload.merchantId)
        product = find_product(db, payload.productId)
        if not merchant or not product or not is_seller_product(product, merchant["id"]):
            raise HTTPException(404, "Seller listing not found")
        removal = product.get("adminRemoval")
        if product.get("status") != "archived" or not isinstance(removal, dict):
            raise HTTPException(409, "This seller listing is not archived by Admin")
        updated = dict(product)
        archived_channels = product.get("channels") if isinstance(product.get("channels"), dict) else {}
        updated["status"] = str(removal.get("status") or "pending_review")
        updated["channels"] = {**archived_channels,
                               "marketplace": bool(removal.get("marketplace"))}
        updated["featured"] = bool(removal.get("featured")) and updated["channels"].get("marketplace") is True
        updated.pop("adminRemoval", None)
        updated["updatedAt"] = iso(now())
        put_row(db, "product", product["slug"], updated)
        audit(db, "admin", staff.email, "merchant.product.restore", product["slug"], "restored previous state")
        db.commit()
        return {"product": updated}


@router.post("/merchant/profile-request/decision")
def decide_merchant_profile_request(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    payload: MerchantProfileDecisionIn = Body(...),
):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        request = db.get(MerchantProfileRequest, payload.id)
        if not request or request.status != "pending_review":
            raise HTTPException(404, "Pending profile request not found")
        decision = payload.decision.strip().lower()
        if decision not in {"approve", "changes", "reject"}:
            raise HTTPException(400, "Decision must be approve, changes, or reject")
        note = (payload.note or "").strip()
        if decision in {"changes", "reject"} and not note:
            raise HTTPException(422, "Add a note so the seller knows what to change")
        merchant = find_merchant(db, request.merchant_id)
        if not merchant:
            raise HTTPException(404, "Seller account no longer exists")
        if decision == "approve":
            before_name = merchant.get("name")
            updated = {**merchant, **(request.profile or {})}
            put_row(db, "merchant", merchant["slug"], updated)
            if updated.get("name") != before_name:
                for product in seller_products(db, merchant["id"]):
                    product["merchantName"] = updated["name"]
                    put_row(db, "product", product["slug"], product)
            request.status = "approved"
        elif decision == "changes":
            request.status = "changes_requested"
        else:
            request.status = "rejected"
        request.note = note
        request.reviewed_by = staff.email
        request.reviewed_at = now()
        audit(db, "admin", staff.email, f"merchant.profile.{decision}", merchant["slug"], note or "Profile approved")
        db.commit()
        return {"request": {"id": request.id, "status": request.status, "note": request.note}}


@router.get("/merchant/profile-requests")
def pending_merchant_profile_requests(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """List pending seller profile snapshots for the unified Admin Review queue."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        requests = db.scalars(
            select(MerchantProfileRequest)
            .where(MerchantProfileRequest.status == "pending_review")
            .order_by(MerchantProfileRequest.submitted_at.asc())
        ).all()
        profile_fields = (
            "name", "tagline", "about", "location", "logo", "businessName", "businessEmail", "businessPhone",
            "addressLine1", "addressLine2", "city", "region", "postalCode", "country", "website",
            "showBusinessEmail", "showPhone",
        )
        items = []
        for request in requests:
            merchant = find_merchant(db, request.merchant_id)
            if not merchant:
                continue
            items.append({
                "merchantId": merchant["id"], "merchantName": merchant.get("name", "Seller"),
                "merchantSlug": merchant.get("slug", ""),
                "currentProfile": {key: merchant.get(key, "") for key in profile_fields},
                "request": {
                    "id": request.id, "profile": request.profile or {}, "status": request.status,
                    "note": request.note or "", "submittedBy": request.submitted_by,
                    "submittedAt": iso(request.submitted_at), "reviewedBy": request.reviewed_by,
                    "reviewedAt": iso(request.reviewed_at) if request.reviewed_at else None,
                },
            })
        return {"items": items, "total": len(items)}


# ── Customers ──────────────────────────────────────────────────────────────

@router.get("/users")
def users(session: Optional[str] = Header(None, alias="X-Ferix-Session"), search: Optional[str] = None, segment: Optional[str] = None):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.view")
        rows = [_user_row(db, u) for u in db.scalars(select(User)).all()]
        rows.sort(key=lambda r: -r["spent"])
        counts: dict[str, int] = {"all": len(rows)}
        for row in rows:
            counts[row["segment"]] = counts.get(row["segment"], 0) + 1
        filtered = rows
        if search:
            q = search.strip().lower()
            # Name or email, and the phone too: support often has the number.
            filtered = [r for r in filtered
                        if q in r["name"].lower() or q in r["email"].lower() or q in (r.get("phone") or "").lower()]
        if segment and segment != "all":
            if segment == "blocked":
                filtered = [r for r in filtered if r["blocked"]]
            else:
                filtered = [r for r in filtered if r["segment"] == segment]
        return {"users": filtered, "total": len(filtered), "counts": counts,
                "blocked": sum(1 for r in rows if r["blocked"]),
                "lifetime": round(sum(r["spent"] for r in rows), 2),
                "orders": sum(r["orders"] for r in rows)}


@router.get("/user")
def user(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.view")
        found = db.get(User, id)
        if not found:
            raise HTTPException(404, "Customer not found")
        row = _user_row(db, found)
        orders = [_order_row(db, r) for r in db.scalars(select(Order).where(Order.user_id == id)).all()
                  if str((r.data or {}).get("channel") or "").lower() == "marketplace"]
        from core import Address, Review, Wishlist
        addresses = [a.data for a in db.scalars(select(Address).where(Address.user_id == id)).all()]
        reviews = [r.data for r in db.scalars(select(Review).where(Review.user_id == id)).all()]
        wish = db.scalar(select(Wishlist).where(Wishlist.user_id == id))
        saved = [p for p in all_products(db) if wish and p["id"] in (wish.product_ids or [])]
        return {
            "user": {"id": found.id, "name": found.name, "email": found.email, "phone": found.phone,
                     "initials": row["initials"], "createdAt": iso(found.created_at), "settings": found.settings or {}},
            "orders": orders,
            "addresses": [{"id": a.get("id", ""), "label": a.get("label", "Home"), "name": a.get("name", ""),
                           "line1": a.get("line1", ""), "city": a.get("city", ""),
                           "country": a.get("country", ""), "isDefault": a.get("isDefault", False)} for a in addresses],
            "reviews": [{"id": r.get("id", ""), "productId": r.get("productId", ""), "rating": r.get("rating", 0),
                         "title": r.get("title", ""), "body": r.get("body", ""), "date": r.get("date", "")} for r in reviews],
            "wishlist": [{"id": p["id"], "slug": p["slug"], "title": p["title"], "price": p["price"],
                          "merchantName": p.get("merchantName", "")} for p in saved],
            "follows": [{"id": merchant["id"], "slug": merchant.get("slug", ""), "name": merchant.get("name", ""),
                         "card": {"id": merchant["id"], "slug": merchant.get("slug", ""), "name": merchant.get("name", ""),
                                  "logo": merchant.get("logo", ""), "verified": merchant.get("verified", False)}}
                        for merchant_id in ((found.settings or {}).get("followed_sellers") or [])
                        if (merchant := find_merchant(db, str(merchant_id))) and is_public_store(merchant)],
            "stats": {"orders": row["orders"], "spent": row["spent"], "averageOrder": row["averageOrder"],
                      "addresses": len(addresses), "reviews": len(reviews), "saved": len(saved),
                      "follows": sum(1 for merchant_id in ((found.settings or {}).get("followed_sellers") or [])
                                    if (merchant := find_merchant(db, str(merchant_id))) and is_public_store(merchant))},
        }


# ── Orders ─────────────────────────────────────────────────────────────────

@router.get("/orders")
def orders(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
           search: Optional[str] = None, status: Optional[str] = None, channel: Optional[str] = None,
           merchant: Optional[str] = None):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "orders.view")
        rows = [_order_row(db, r) for r in db.scalars(select(Order).order_by(Order.placed_at.desc())).all()
                if str((r.data or {}).get("channel") or "").lower() == "marketplace"]
        counts: dict[str, int] = {"all": len(rows)}
        for row in rows:
            counts[row["fulfillment"]] = counts.get(row["fulfillment"], 0) + 1
        counts["paid"] = sum(o.get("payment") in PAID_PAYMENT_STATES for o in rows)
        counts["refunded"] = sum(o.get("payment") == "refunded" for o in rows)
        filtered = rows
        if search:
            q = search.lower()
            filtered = [o for o in filtered if q in o["number"].lower() or q in o["customer"]["name"].lower()
                        or q in o["merchantName"].lower()]
        if status and status != "all":
            filtered = [o for o in filtered if o["fulfillment"] == status]
        if channel and channel not in {"all", "marketplace"}:
            raise HTTPException(400, "The Admin order console covers Ferixas marketplace orders only.")
        if merchant and merchant != "all":
            filtered = [o for o in filtered if o["merchantId"] == merchant]
        return {"orders": filtered, "total": len(filtered), "counts": counts,
                "gmv": round(sum(o["total"] for o in filtered if o.get("payment") in PAID_PAYMENT_STATES
                                 and o.get("fulfillment") != "cancelled"), 2),
                "commission": round(sum(o["commission"] for o in filtered if o.get("payment") in PAID_PAYMENT_STATES
                                         and o.get("fulfillment") != "cancelled"), 2),
                "merchants": sorted({(o["merchantId"], o["merchantName"]) for o in rows} - {("", "")},
                                    key=lambda pair: pair[1]) and [{"id": i, "name": n} for i, n in sorted({(o["merchantId"], o["merchantName"]) for o in rows}, key=lambda p: p[1])]}


# ── Analytics ──────────────────────────────────────────────────────────────

@router.get("/analytics")
def analytics(session: Optional[str] = Header(None, alias="X-Ferix-Session"), days: int = 30):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "analytics.view")
        merchants = [_merchant_row(db, m) for m in all_merchants(db)]
        orders = [_order_row(db, r) for r in db.scalars(select(Order)).all()
                  if str((r.data or {}).get("channel") or "").lower() == "marketplace"]
        paid_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                       and o.get("fulfillment") != "cancelled"]
        products = all_products(db)
        official_products = [p for p in products if is_platform_product(p)]
        marketplace_listings = [p for p in products if marketplace_product_available(db, p)]
        span = max(7, min(180, days))
        sold_units = _order_product_units(paid_orders)

        series = []
        from datetime import date as _date_t
        today = now().date()
        for offset in range(span - 1, -1, -1):
            day = (today - timedelta(days=offset)).isoformat()
            rows = [o for o in paid_orders if _date(o["placedAt"]) == day]
            series.append({"date": day, "gmv": round(sum(o["total"] for o in rows), 2),
                           "commission": round(sum(o["commission"] for o in rows), 2),
                           "orders": len(rows)})

        gmv = round(sum(o["total"] for o in paid_orders), 2)
        commission = round(sum(o["commission"] for o in paid_orders), 2)
        by_category: dict[str, float] = {}
        for order in paid_orders:
            for item in order["items"]:
                product = next((p for p in products if p["id"] == item.get("productId")), None)
                key = (product or {}).get("category", "other")
                by_category[key] = round(by_category.get(key, 0) + item.get("price", 0) * item.get("qty", 0), 2)

        product_sales: dict[str, dict] = {}
        for order in paid_orders:
            if _days_between(order.get("placedAt", "")) >= 30:
                continue
            for item in order.get("items", []):
                product_id = str(item.get("productId", ""))
                if not product_id:
                    continue
                record = product_sales.setdefault(product_id, {"sold30d": 0, "revenue": 0.0})
                try:
                    quantity = max(0, int(item.get("qty", 0)))
                    line_price = float(item.get("price", 0) or 0)
                except (TypeError, ValueError):
                    continue
                record["sold30d"] += quantity
                record["revenue"] = round(record["revenue"] + line_price * quantity, 2)
        product_by_id = {product["id"]: product for product in products}
        top_products = []
        for product_id, sales in product_sales.items():
            product = product_by_id.get(product_id)
            if not product:
                continue
            top_products.append({"id": product_id, "slug": product.get("slug", ""), "title": product.get("title", ""),
                                 "merchantName": product.get("merchantName", ""), "sold30d": sales["sold30d"],
                                 "price": product.get("price", 0), "revenue": sales["revenue"]})

        return {
            "series": series,
            "totals": {
                "gmv": gmv, "commission": commission, "merchantNet": round(gmv - commission, 2),
                "orders": len(paid_orders),
                "averageOrder": round(gmv / len(paid_orders), 2) if paid_orders else 0.0,
                "deliveredRate": round((sum(o["fulfillment"] == "delivered" for o in paid_orders) / len(paid_orders) * 100) if paid_orders else 0, 1),
                "merchants": len(merchants), "activeMerchants": sum(m["status"] == "active" for m in merchants),
                "reviewMerchants": sum(m["status"] == "review" for m in merchants),
                "suspendedMerchants": sum(m["status"] == "suspended" for m in merchants),
                "products": len(official_products),
                "marketplaceListings": len(marketplace_listings),
                "soldUnits": sum(sold_units.values()),
            },
            "byMerchant": sorted([{"id": m["id"], "name": m["name"], "slug": m["slug"], "gmv": m["gmv"],
                                   "commission": m["commission"], "orders": m["orders"]} for m in merchants],
                                 key=lambda m: -m["gmv"]),
            "byChannel": {"marketplace": gmv},
            "byCategory": [{"category": k, "name": k.title(), "revenue": v} for k, v in sorted(by_category.items(), key=lambda kv: -kv[1])],
            "topProducts": sorted(top_products, key=lambda product: -product["revenue"])[:10],
            "plans": [{"plan": plan, "merchants": sum(m["plan"] == plan for m in merchants)}
                      for plan in sorted({m["plan"] for m in merchants})],
        }


# ── Settings ───────────────────────────────────────────────────────────────

@router.get("/settings")
def settings(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")

        require_permission(staff, "settings.manage")
        return {
            "settings": _settings(db),
            # What the shop is really charging right now, resolved the same way a
            # cart resolves it, so the panel can never show a number the shop
            # does not use.
            "effective": commerce_policy(db),
            "admin": {"email": staff.email, "role": staff.role, "permissions": staff.permissions},
            "admins": [s.email for s in db.scalars(select(StaffUser).where(StaffUser.subject_type == "admin")).all()],
            "counts": {"merchants": len(all_merchants(db)), "categories": len(all_categories(db)),
                       "collections": len(all_collections(db)), "products": len(all_products(db))},
            "defaults": DEFAULT_SETTINGS,
        }


@router.patch("/settings")
def update_settings(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: SettingsPatch = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "settings.manage")
        current = _settings(db)
        for field in DEFAULT_SETTINGS:
            value = getattr(payload, field, None)
            if value is not None:
                current[field] = value
        _save_settings(db, current)
        audit(db, "admin", staff.email, "settings.update", "platform", "Platform settings saved")
        db.commit()
        return {"settings": current}


# ── Catalogue (Ferixas-owned products) ─────────────────────────────────────

@router.get("/catalog/products")
def catalog_products(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                     search: Optional[str] = None, category: Optional[str] = None,
                     status: Optional[str] = None, owner: Optional[str] = None):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        scope = (owner or "official").strip().lower()
        if scope != "official":
            raise HTTPException(400, "The platform catalogue contains Ferixas Official products only. Use seller review or merchant records for seller-owned listings.")
        rows = [p for p in all_products(db) if is_platform_product(p)]
        order_rows = [_order_row(db, row) for row in db.scalars(select(Order)).all()]
        sold30 = _order_product_units(order_rows, days=30)
        counts = {"all": len(rows), "official": len(rows)}
        for row in rows:
            counts[row.get("status", "active")] = counts.get(row.get("status", "active"), 0) + 1
        filtered = rows
        if search:
            q = search.lower()
            filtered = [p for p in filtered if q in p["title"].lower() or q in p.get("sku", "").lower()]
        if category and category != "all":
            filtered = [p for p in filtered if p.get("category") == category]
        if status and status != "all":
            filtered = [p for p in filtered if p.get("status") == status]
        return {
            "products": [{"id": p["id"], "slug": p["slug"], "title": p["title"], "sku": p.get("sku", ""),
                          "price": p.get("price", 0), "compareAt": p.get("compareAt"), "stock": p.get("stock", 0),
                          "status": p.get("status", "active"), "category": p.get("category", ""),
                          "brand": p.get("brand", ""), "brandName": p.get("brandName", ""),
                          "merchantId": p.get("merchantId", ""), "merchantName": p.get("merchantName", ""),
                          # No photo means no photo: the screens render an empty frame. This used to
                # invent a generated thumbnail, so a listing that had never had an
                # image looked photographed.
                "image": (p.get("images") or [None])[0],
                          "images": p.get("images", []), "description": p.get("description", ""),
                          "bullets": p.get("bullets", []), "variants": p.get("variants", []),
                          "tags": p.get("tags", []), "seoTitle": p.get("seoTitle", ""),
                          "seoDescription": p.get("seoDescription", ""),
                          "lowStockAt": p.get("lowStockAt", 8),
                          "shipping_amount": p.get("shipping_amount"),
                          "estimated_delivery_days": p.get("estimated_delivery_days"),
                          "package_weight": p.get("package_weight"),
                          "package_dimensions": p.get("package_dimensions", ""),
                          "shipping_origin": p.get("shipping_origin", ""),
                          "channels": p.get("channels") or {}, "featured": p.get("featured", False),
                          "collections": p.get("collections", []), "sold30d": sold30.get(p["id"], 0),
                          "updatedAt": p.get("updatedAt", "")} for p in filtered],
            "total": len(filtered), "counts": counts,
            "categories": sorted({p.get("category") for p in rows if p.get("category")}),
            "collections": [{"slug": c["slug"], "name": c["name"]} for c in all_collections(db)],
        }


@router.post("/catalog/product")
def catalog_create(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        title = (payload.get("title") or "").strip()
        if not title:
            raise HTTPException(400, "A product needs a title")
        slug = payload.get("slug") or "".join(c.lower() if c.isalnum() else "-" for c in title).strip("-")
        if find_product(db, slug):
            slug = f"{slug}-{new_id('x', 4)}"
        owner_id = payload.get("merchantId") or "ferixas-official"
        is_platform = (owner_id == "ferixas-official")
        owner = find_merchant(db, owner_id)
        if not owner and is_platform:
            owner = {"id": "ferixas-official", "name": "Ferixas Official", "slug": "ferixas-official"}
        if not owner:
            raise HTTPException(404, "Choose an existing seller for this product")
        try:
            price = float(payload.get("price") or 0)
            stock = max(0, int(payload.get("stock") or 0))
            compare_at = float(payload["compareAt"]) if payload.get("compareAt") not in (None, "") else None
            shipping_amount = float(payload["shipping_amount"]) if payload.get("shipping_amount") not in (None, "") else None
            estimated_delivery_days = int(payload["estimated_delivery_days"]) if payload.get("estimated_delivery_days") not in (None, "") else None
            package_weight = float(payload["package_weight"]) if payload.get("package_weight") not in (None, "") else None
            low_stock_at = max(1, int(payload.get("lowStockAt") or 8))
        except (TypeError, ValueError):
            raise HTTPException(400, "Check the product price, stock and shipping values")
        if price < 0 or (compare_at is not None and compare_at < 0) or (shipping_amount is not None and shipping_amount < 0) or (package_weight is not None and package_weight < 0) or (estimated_delivery_days is not None and estimated_delivery_days < 0):
            raise HTTPException(400, "Price, stock and shipping values cannot be negative")
        category_key = str(payload.get("category") or "").strip()
        # Keep accepting legacy category slugs on operator-created records: older
        # imports and the existing admin contract may create the taxonomy row in a
        # later operation. Public/category editors still source choices from the
        # managed taxonomy, and collection/brand references remain strict.
        collection_values = payload.get("collections") or []
        known_collections = {str(c.get("slug")) for c in all_collections(db)} | {str(c.get("id")) for c in all_collections(db)}
        if any(str(value) not in known_collections for value in collection_values):
            raise HTTPException(400, "Choose collections from the managed collection list")
        brand_key = str(payload.get("brand") or "").strip()
        brand = next((b for b in all_brands(db) if brand_key and brand_key in {str(b.get("id") or ""), str(b.get("slug") or "")}), None)
        if brand_key and not brand:
            raise HTTPException(400, "Choose a brand from the managed brand list")
        status = str(payload.get("status") or ("draft" if is_platform else "pending_review"))
        if is_platform and status not in {"draft", "approved", "archived"}:
            raise HTTPException(400, "Choose draft, approved or archived status")
        
        # Seller-owned catalog records always enter the same admin review gate,
        # including products created on a seller's behalf by an operator.
        origin = "platform" if is_platform else "seller"
        default_status = "draft" if is_platform else "pending_review"
        
        product = {
            "id": new_id("prd"), "slug": slug, "title": title,
            "merchantId": owner["id"], "merchantName": owner["name"], "merchantSlug": owner["slug"],
            "category": payload.get("category") or "home",
            "description": payload.get("description") or "",
            "bullets": payload.get("bullets") or [], "tags": payload.get("tags") or [],
            "brand": brand.get("slug", brand.get("id", "")) if brand else "",
            "brandSlug": brand.get("slug", "") if brand else "",
            "brandId": brand.get("id", "") if brand else "",
            "brandName": brand.get("name", "") if brand else "",
            "collections": payload.get("collections") or [],
            "images": payload.get("images") or [],
            "plates": [], "price": price, "compareAt": compare_at, "discount": None,
            "sku": payload.get("sku") or f"FX-{new_id('', 5).upper()}",
            "stock": stock, "lowStockAt": low_stock_at,
            "rating": 0.0, "ratingBreakdown": {}, "reviewCount": 0,
            "variants": payload.get("variants") or [], "status": (payload.get("status") or default_status) if is_platform else "pending_review",
            "reviewStatus": "in_review" if not is_platform else None,
            "channels": {"store": bool(payload.get("store", True)) if is_platform else False,
                         "marketplace": bool(payload.get("marketplace", True)) if is_platform else True},
            "featured": bool(payload.get("featured")),
            "createdAt": iso(now()), "updatedAt": iso(now()), "sold30d": 0, "views30d": 0,
            "seoTitle": payload.get("seoTitle") or title,
            "seoDescription": payload.get("seoDescription") or (payload.get("description") or "")[:155],
            "shipping_amount": shipping_amount,
            "estimated_delivery_days": estimated_delivery_days,
            "package_weight": package_weight,
            "package_dimensions": str(payload.get("package_dimensions") or "").strip(),
            "shipping_origin": str(payload.get("shipping_origin") or "").strip(),
            "origin": origin,
        }
        put_row(db, "product", slug, product)
        audit(db, "admin", staff.email, "catalog.create", slug, title)
        db.commit()
        return {"product": product}


@router.patch("/catalog/product")
def catalog_update(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: ProductPatch = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        target = find_product(db, payload.id or payload.slug or "")
        if not target:
            raise HTTPException(404, "Product not found")
        if not is_platform_product(target):
            raise HTTPException(403, "Seller-owned products must be managed through the seller review workflow.")
        updated = dict(target)
        if payload.status is not None and payload.status not in {"draft", "approved", "archived"}:
            raise HTTPException(400, "Choose draft, approved or archived status")
        for field in ("title", "category", "description", "status", "images", "bullets", "variants", "collections", "tags", "compareAt", "featured", "sku", "lowStockAt", "seoTitle", "seoDescription", "shipping_amount", "estimated_delivery_days", "package_weight", "package_dimensions", "shipping_origin"):
            if field in payload.model_fields_set:
                updated[field] = getattr(payload, field)
        if "brand" in payload.model_fields_set:
            brand_key = str(payload.brand or "").strip()
            brand = next((b for b in all_brands(db) if brand_key and brand_key in {str(b.get("id") or ""), str(b.get("slug") or "")}), None)
            if brand_key and not brand:
                raise HTTPException(400, "Choose a brand from the managed brand list")
            updated["brand"] = brand.get("slug", brand.get("id", "")) if brand else ""
            updated["brandSlug"] = brand.get("slug", "") if brand else ""
            updated["brandId"] = brand.get("id", "") if brand else ""
            updated["brandName"] = brand.get("name", "") if brand else ""
        if payload.price is not None:
            if payload.price < 0:
                raise HTTPException(400, "Price cannot be negative")
            updated["price"] = float(payload.price)
        if payload.stock is not None:
            if payload.stock < 0:
                raise HTTPException(400, "Stock cannot be negative")
            updated["stock"] = int(payload.stock)
        if payload.lowStockAt is not None and payload.lowStockAt < 1:
            raise HTTPException(400, "Low-stock threshold must be at least one")
        if payload.estimated_delivery_days is not None and payload.estimated_delivery_days < 0:
            raise HTTPException(400, "Estimated delivery cannot be negative")
        if payload.shipping_amount is not None and payload.shipping_amount < 0:
            raise HTTPException(400, "Shipping amount cannot be negative")
        if payload.package_weight is not None and payload.package_weight < 0:
            raise HTTPException(400, "Package weight cannot be negative")
        if payload.store is not None or payload.marketplace is not None:
            channels = dict(updated.get("channels") or {})
            if payload.store is not None:
                channels["store"] = payload.store
            if payload.marketplace is not None:
                channels["marketplace"] = payload.marketplace
            updated["channels"] = channels
        updated["updatedAt"] = iso(now())
        put_row(db, "product", target["slug"], updated)
        audit(db, "admin", staff.email, "catalog.update", target["slug"], updated.get("title", ""))
        db.commit()
        return {"product": updated}


@router.delete("/catalog/product")
def catalog_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        target = find_product(db, str(payload.get("id") or payload.get("slug") or ""))
        if not target:
            raise HTTPException(404, "Product not found")
        if not is_platform_product(target):
            raise HTTPException(403, "Seller-owned products cannot be removed from the platform catalogue.")
        drop_row(db, "product", target["slug"])
        audit(db, "admin", staff.email, "catalog.delete", target["slug"], target.get("title", ""))
        db.commit()
        return {"removed": target["id"]}


# ── Product Approval Workflow ──────────────────────────────────────────────

@router.get("/catalog/products/pending")
def pending_review_queue(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Get all products awaiting admin review."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        from core import pending_products
        pending = pending_products(db)
        return {
            "products": [{
                "id": p["id"], "slug": p["slug"], "title": p["title"],
                "merchantId": p.get("merchantId", ""), "merchantName": p.get("merchantName", ""),
                "category": p.get("category", ""), "price": p.get("price", 0),
                "stock": p.get("stock", 0), "sku": p.get("sku", ""),
                # No photo means no photo: the screens render an empty frame. This used to
                # invent a generated thumbnail, so a listing that had never had an
                # image looked photographed.
                "image": (p.get("images") or [None])[0],
                "channels": p.get("channels") or {},
                "shipping_amount": p.get("shipping_amount"),
                "estimated_delivery_days": p.get("estimated_delivery_days"),
                "section_tags": p.get("section_tags", []),
                "placementRequests": p.get("placementRequests") or p.get("section_tags", []),
                "approvedSectionTags": p.get("approvedSectionTags", []),
                "placementStatus": p.get("placementStatus", "none"),
                "createdAt": p.get("createdAt", ""),
                "updatedAt": p.get("updatedAt", ""),
            } for p in pending],
            "total": len(pending),
        }


@router.patch("/catalog/products/approve", deprecated=True)
def approve_product(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Block the old approval shortcut; all submissions use the review decision workflow."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        raise HTTPException(410, "Use /admin/review/decision so seller ownership and publication rules are enforced.")


@router.patch("/catalog/products/reject", deprecated=True)
def reject_product(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Block the old moderation shortcut; all submissions use the review decision workflow."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        raise HTTPException(410, "Use /admin/review/decision so seller ownership and publication rules are enforced.")


# ── Review Queue API (consumed by WebPhase/admin) ─────────────────────────────

@router.get("/review/queue")
def review_queue(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Get the admin review queue for all pending seller submissions."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        from core import pending_products
        pending = pending_products(db)
        return {
            "items": [{
                "id": p["id"], "slug": p["slug"], "title": p["title"],
                "merchantId": p.get("merchantId", ""),
                "merchantName": p.get("merchantName", ""),
                "price": p.get("price", 0), "stock": p.get("stock", 0),
                "compareAt": p.get("compareAt"), "description": p.get("description", ""),
                "bullets": p.get("bullets", []), "tags": p.get("tags", []),
                "variants": p.get("variants", []), "images": p.get("images", []),
                "collections": p.get("collections", []),
                "seoTitle": p.get("seoTitle", ""), "seoDescription": p.get("seoDescription", ""),
                "category": p.get("category", ""),
                "brandName": p.get("brandName") or "",
                # No photo means no photo: the screens render an empty frame. This used to
                # invent a generated thumbnail, so a listing that had never had an
                # image looked photographed.
                "image": (p.get("images") or [None])[0],
                "channels": p.get("channels") or {},
                "shipping_amount": p.get("shipping_amount"),
                "estimated_delivery_days": p.get("estimated_delivery_days"),
                "package_weight": p.get("package_weight"),
                "package_dimensions": p.get("package_dimensions"),
                "shipping_origin": p.get("shipping_origin"),
                "section_tags": p.get("section_tags", []),
                "status": p.get("status", "pending_review"),
                "createdAt": p.get("createdAt", ""),
                "reviewStatus": p.get("reviewStatus") or "in_review",
                "reviewNote": p.get("reviewNote") or "",
                "section_tags": p.get("section_tags") or [],
                "placementRequests": p.get("placementRequests") or p.get("section_tags") or [],
                "approvedSectionTags": p.get("approvedSectionTags") or [],
                "placementStatus": p.get("placementStatus") or "none",
                "submittedAt": p.get("submittedAt") or "",
                "submittedBy": p.get("submittedBy") or "",
            } for p in pending],
            "counts": {
                "pending_review": sum(p.get("status") == "pending_review" for p in pending),
                "all": len(pending),
            },
        }


@router.post("/review/decision")
def review_decision(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Approve, ask for changes, or reject a pending product."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")
        product_id = str(payload.get("id") or "")
        decision = str(payload.get("decision") or "").strip()
        note = str(payload.get("note") or "").strip()
        placement = payload.get("placement")
        
        if not product_id:
            raise HTTPException(400, "Which product?")
        if decision not in ("approve", "changes", "reject"):
            raise HTTPException(400, "Unrecognised decision")
        
        target = find_product(db, product_id)
        if not target:
            raise HTTPException(404, "Product not found")
        if not is_seller_marketplace_product(target):
            raise HTTPException(409, "Only seller-owned Ferixas marketplace submissions can enter this review workflow.")
        if target.get("status") != "pending_review":
            raise HTTPException(409, "Product is no longer pending review")
        
        updated = dict(target)
        if decision == "approve":
            updated["status"] = "approved"
            updated["reviewStatus"] = "approved"
            updated["reviewNote"] = ""
            updated.pop("rejection_reason", None)
            updated.pop("rejectionReason", None)
            requested_sections = list(dict.fromkeys(
                (updated.get("placementRequests") or updated.get("section_tags") or [])
                + ([placement] if placement else [])
            ))
            updated["placementRequests"] = requested_sections
            updated["approvedSectionTags"] = []
            from core import ContentDocument, SectionPlacement
            from cms_sections import moment_of
            # A seller can remove or change requested sections on resubmission.
            # Replace the old approved placement set so the public resolver never
            # keeps a stale section membership after the next approval.
            for old_placement in db.scalars(
                select(SectionPlacement).where(SectionPlacement.product_id == target["id"])
            ).all():
                db.delete(old_placement)
            for request in requested_sections:
                if "__" not in request:
                    continue
                document_id, section_id = request.split("__", 1)
                document = db.get(ContentDocument, document_id)
                if not document or document.owner_type != "platform":
                    continue
                source = dict(document.data or {})
                section = next((item for item in source.get("sections", [])
                                if item.get("id") == section_id
                                and is_assignable_product_section(document, item)), None)
                if not section:
                    continue
                existing = db.scalar(select(SectionPlacement).where(
                    SectionPlacement.product_id == target["id"],
                    SectionPlacement.document_id == document_id,
                    SectionPlacement.section_id == section_id,
                ))
                if not existing:
                    term_sets = updated.get("placementTerms") if isinstance(updated.get("placementTerms"), dict) else {}
                    terms = term_sets.get(request, {}) if isinstance(term_sets.get(request, {}), dict) else {}
                    base_price = float(target.get("price") or 0)
                    base_compare_at = float(target.get("compareAt") or 0)
                    base_quantity = int(target.get("stock") or 0)
                    placement_price = float(terms["price"]) if terms.get("price") is not None else base_price
                    placement_compare_at = float(terms["compareAt"]) if terms.get("compareAt") is not None else base_compare_at
                    placement_quantity = int(terms["quantity"]) if terms.get("quantity") is not None else base_quantity
                    placement_position = int(terms.get("position") or 1)
                    placement_config = {
                        key: value for key, value in terms.items()
                        if key not in {"price", "compareAt", "quantity", "position", "startsAt", "endsAt"}
                    }
                    db.add(SectionPlacement(
                        id=new_id("plc"), product_id=target["id"], product_slug=target["slug"],
                        document_id=document_id, section_id=section_id, section_type=section.get("type", ""),
                        price=placement_price, compare_at=placement_compare_at,
                        quantity=placement_quantity, position=placement_position,
                        starts_at=moment_of(terms.get("startsAt")),
                        ends_at=moment_of(terms.get("endsAt")),
                        config=placement_config,
                    ))
                updated["approvedSectionTags"].append(request)
            updated["placementStatus"] = "approved" if updated["approvedSectionTags"] else "none"
        elif decision == "changes":
            from core import SectionPlacement
            for old_placement in db.scalars(select(SectionPlacement).where(SectionPlacement.product_id == target["id"])).all():
                db.delete(old_placement)
            audit(db, "admin", staff.email, "placement.remove", target["slug"], "changes_requested")
            updated["reviewStatus"] = "changes_requested"
            updated["reviewNote"] = note
            updated["placementStatus"] = "changes_requested"
            # stays pending_review so it stays out of the shop
        else:
            from core import SectionPlacement
            for old_placement in db.scalars(select(SectionPlacement).where(SectionPlacement.product_id == target["id"])).all():
                db.delete(old_placement)
            audit(db, "admin", staff.email, "placement.remove", target["slug"], "rejected")
            updated["status"] = "rejected"
            updated["rejectionReason"] = note or "Admin rejected"
            updated["rejection_reason"] = note or "Admin rejected"
            updated["reviewStatus"] = "rejected"
            updated["placementStatus"] = "rejected"
        
        updated["updatedAt"] = iso(now())
        put_row(db, "product", target["slug"], updated)
        audit(db, "admin", staff.email, f"product.{decision}", target["slug"], note or f"Decision: {decision}")
        db.commit()
        
        return {"product": updated}


# ── Categories ─────────────────────────────────────────────────────────────

@router.get("/catalog/categories")
def catalog_categories(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        rows = all_categories(db)
        products = all_products(db)
        return {"categories": sorted([{**c, "count": sum(p.get("category") == c["slug"] for p in products)} for c in rows],
                                     key=lambda c: c.get("position", 0))}


@router.post("/catalog/category")
def catalog_category(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: CategoryIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        slug = payload.slug or "".join(c.lower() if c.isalnum() else "-" for c in (payload.name or "")).strip("-")
        if not slug:
            raise HTTPException(400, "A category needs a name")
        existing = next((c for c in all_categories(db) if c["slug"] == slug), {})
        row = {
            **existing, "id": existing.get("id", slug), "slug": slug,
            "name": payload.name or existing.get("name", slug.title()),
            "blurb": payload.blurb if payload.blurb is not None else existing.get("blurb", ""),
            "glyph": payload.glyph or existing.get("glyph", "Tag"),
            "image": payload.image if payload.image is not None else existing.get("image", ""),
            "imageUrl": payload.image if payload.image is not None else existing.get("imageUrl", existing.get("image", "")),
            "showInNav": payload.showInNav if payload.showInNav is not None else existing.get("showInNav", True),
            "showAsTile": payload.showAsTile if payload.showAsTile is not None else existing.get("showAsTile", True),
            "showAsText": payload.showAsText if payload.showAsText is not None else existing.get("showAsText", False),
            "visible": payload.visible if payload.visible is not None else existing.get("visible", True),
            "position": payload.position if payload.position is not None else existing.get("position", 0),
        }
        put_row(db, "category", slug, row)
        audit(db, "admin", staff.email, "category.save", slug, row["name"])
        db.commit()
        return {"category": row}


@router.delete("/catalog/category")
def catalog_category_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        slug = str(payload.get("slug") or "")
        if any(str(product.get("category") or "") == slug for product in all_products(db)):
            raise HTTPException(409, "This department is assigned to products. Reassign those products or hide the department instead of deleting it.")
        if not drop_row(db, "category", slug):
            raise HTTPException(404, "Category not found")
        audit(db, "admin", staff.email, "category.delete", slug, "")
        db.commit()
        return {"removed": slug}


# ── Collections ────────────────────────────────────────────────────────────

@router.get("/catalog/collections")
def catalog_collections(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        products = all_products(db)
        return {"collections": sorted([{**c, "count": sum(c["slug"] in (p.get("collections") or []) for p in products)}
                                       for c in all_collections(db)], key=lambda c: c.get("position", 0))}


@router.post("/catalog/collection")
def catalog_collection(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: CollectionIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        slug = payload.slug or "".join(c.lower() if c.isalnum() else "-" for c in (payload.name or "")).strip("-")
        if not slug:
            raise HTTPException(400, "A collection needs a name")
        existing = next((c for c in all_collections(db) if c["slug"] == slug), {})
        row = {
            **existing, "id": existing.get("id", slug), "slug": slug,
            "name": payload.name or existing.get("name", slug.title()),
            "blurb": payload.blurb if payload.blurb is not None else existing.get("blurb", ""),
            "image": payload.image if payload.image is not None else existing.get("image", ""),
            "visible": payload.visible if payload.visible is not None else existing.get("visible", True),
            "position": payload.position if payload.position is not None else existing.get("position", 0),
        }
        put_row(db, "collection", slug, row)
        audit(db, "admin", staff.email, "collection.save", slug, row["name"])
        db.commit()
        return {"collection": row}


@router.delete("/catalog/collection")
def catalog_collection_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        slug = str(payload.get("slug") or "")
        if any(slug in (product.get("collections") or []) for product in all_products(db)):
            raise HTTPException(409, "This collection is assigned to products. Reassign those products or hide the collection instead of deleting it.")
        if not drop_row(db, "collection", slug):
            raise HTTPException(404, "Collection not found")
        audit(db, "admin", staff.email, "collection.delete", slug, "")
        db.commit()
        return {"removed": slug}


# ── Banners ────────────────────────────────────────────────────────────────

@router.get("/cms/banners")
def cms_banners(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        rows = rows_of(db, "banner")
        return {"banners": sorted(rows, key=lambda b: b.get("position", 0))}


@router.post("/cms/banner")
def cms_banner(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: BannerIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        banner_id = payload.id or new_id("bnr")
        existing = next((b for b in rows_of(db, "banner") if b.get("id") == banner_id), {})
        kind = payload.kind or existing.get("kind", "image")
        media = payload.mediaUrl if payload.mediaUrl is not None else (payload.videoUrl if kind == "video" and payload.videoUrl is not None else (payload.image if kind == "image" and payload.image is not None else existing.get("mediaUrl") or ""))
        if not is_safe_media_url(media):
            raise HTTPException(422, "Banner media must be a local path or HTTPS URL")
        for href in (payload.ctaHref, payload.secondaryHref):
            if href is not None and href and not (str(href).startswith("/") or is_safe_media_url(href, allow_empty=False)):
                raise HTTPException(422, "Banner links must be same-site paths or HTTPS URLs")
        accent = payload.accent if payload.accent is not None else existing.get("accent", "#c8ff3d")
        if accent and not is_safe_css_color(accent):
            raise HTTPException(422, "Choose a valid accent colour code, such as #C8FF3D.")
        row = {
            **existing, "id": banner_id,
            "kind": kind,
            "eyebrow": payload.eyebrow if payload.eyebrow is not None else existing.get("eyebrow", ""),
            "headline": payload.headline if payload.headline is not None else existing.get("headline", ""),
            "body": payload.body if payload.body is not None else existing.get("body", ""),
            "ctaLabel": payload.ctaLabel if payload.ctaLabel is not None else existing.get("ctaLabel", "Shop now"),
            "ctaHref": payload.ctaHref if payload.ctaHref is not None else existing.get("ctaHref", "/browse"),
            "secondaryLabel": payload.secondaryLabel if payload.secondaryLabel is not None else existing.get("secondaryLabel"),
            "secondaryHref": payload.secondaryHref if payload.secondaryHref is not None else existing.get("secondaryHref"),
            "mediaUrl": media, "image": media if kind == "image" else "", "imageUrl": media,
            "videoUrl": media if kind == "video" else None,
            "showText": payload.showText if payload.showText is not None else existing.get("showText", True),
            "accent": accent,
            "audience": payload.audience if payload.audience is not None else existing.get("audience", "everyone"),
            "active": payload.active if payload.active is not None else existing.get("active", True),
            "position": payload.order if payload.order is not None else existing.get("position", 99),
            "status": "published" if (payload.active if payload.active is not None else True) else "draft",
        }
        put_row(db, "banner", banner_id, row)
        audit(db, "admin", staff.email, "banner.save", banner_id, row.get("headline", ""))
        db.commit()
        return {"banner": row}


@router.delete("/cms/banner")
def cms_banner_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        banner_id = str(payload.get("id") or "")
        if not drop_row(db, "banner", banner_id):
            raise HTTPException(404, "Banner not found")
        audit(db, "admin", staff.email, "banner.delete", banner_id, "")
        db.commit()
        return {"removed": banner_id}


# ── Brands (CMS) ────────────────────────────────────────────────────────────

@router.get("/cms/brands")
def cms_brands(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        rows = sorted(rows_of(db, "brand"), key=lambda b: (int(b.get("position", 0)), str(b.get("name", "")).lower()))
        return {"brands": rows}


@router.post("/cms/brand")
def cms_brand_create(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: BrandCreate = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        row = _brand_fields(payload.model_dump())
        row["id"] = new_id("brd")
        _assert_unique_brand_slug(db, row["slug"])
        put_row(db, "brand", row["slug"], row)
        audit(db, "admin", staff.email, "brand.create", row["id"], row["name"])
        db.commit()
        return {"brand": row}


@router.patch("/cms/brand")
def cms_brand_update(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: BrandPatch = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        existing = _brand_by_id(db, payload.id)
        if not existing:
            raise HTTPException(404, "Brand not found")
        values = {key: value for key, value in payload.model_dump().items() if key != "id" and value is not None}
        row = _brand_fields({**existing, **values, "id": existing["id"]}, existing)
        _assert_unique_brand_slug(db, row["slug"], row["id"])
        if row["slug"] != existing.get("slug"):
            old_slug = str(existing.get("slug") or "")
            old_id = str(existing.get("id") or "")
            for product in all_products(db):
                refs = {str(product.get(field) or "") for field in ("brand", "brandSlug", "brandId")}
                if old_slug in refs or old_id in refs:
                    product["brand"] = row["slug"]
                    product["brandSlug"] = row["slug"]
                    product["brandName"] = row["name"]
                    product_slug = str(product.get("slug") or "")
                    if product_slug:
                        put_row(db, "product", product_slug, product)
            drop_row(db, "brand", existing["slug"])
        put_row(db, "brand", row["slug"], row)
        audit(db, "admin", staff.email, "brand.update", row["id"], row["name"])
        db.commit()
        return {"brand": row}


@router.delete("/cms/brand")
def cms_brand_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        existing = _brand_by_id(db, str(payload.get("id") or ""))
        if not existing:
            raise HTTPException(404, "Brand not found")
        old_slug = str(existing.get("slug") or "")
        old_id = str(existing.get("id") or "")
        if any(
            old_slug in {str(product.get(field) or "") for field in ("brand", "brandSlug", "brandId")}
            or old_id in {str(product.get(field) or "") for field in ("brand", "brandSlug", "brandId")}
            for product in all_products(db)
        ):
            raise HTTPException(409, "This brand is assigned to products. Reassign those products or hide the brand instead of deleting it.")
        drop_row(db, "brand", existing["slug"])
        audit(db, "admin", staff.email, "brand.delete", existing["id"], existing["name"])
        db.commit()
        return {"removed": existing["id"]}


# ── Content documents (CMS) ────────────────────────────────────────────────

def _document_json(doc: ContentDocument) -> dict:
    return {"id": doc.id, "ownerType": doc.owner_type, "ownerId": doc.owner_id,
            "documentType": doc.document_type, "title": doc.title, "status": doc.status,
            "data": doc.data, "updatedAt": iso(doc.updated_at), "updatedBy": doc.updated_by}


def _cms_draft(db, document_id: str):
    # Platform CMS pages are live-on-save. Legacy draft rows are promoted during
    # startup migration and must never become an alternate read source again.
    return None


def _assert_cms_revision(draft, expected: Optional[int]) -> None:
    """Reject stale CMS writes instead of silently overwriting another edit."""
    if expected is None:
        return
    actual = int(draft.version) if draft is not None else 0
    if int(expected) != actual:
        raise HTTPException(409, f"This CMS item changed since you opened it (expected revision {expected}, current {actual}). Reload before saving.")


def _draft_title(document, draft) -> str:
    return str(((draft.data if draft is not None else {}) or {}).get("__title") or document.title)


def _merge_cms_data(previous: dict, incoming: dict) -> dict:
    """Merge section payloads by ID so controls hidden by an editor survive saves."""
    result = dict(previous or {})
    for key, value in (incoming or {}).items():
        if key == "sections" and isinstance(value, list):
            existing = {str(section.get("id")): section for section in (result.get("sections") or [])
                        if isinstance(section, dict) and section.get("id") is not None}
            result[key] = [{**existing.get(str(section.get("id")), {}), **section}
                           for section in value if isinstance(section, dict)]
        elif isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = {**result[key], **value}
        else:
            result[key] = value
    return result


def _ensure_document(db, document_id: str) -> ContentDocument:
    doc = db.get(ContentDocument, document_id)
    if doc:
        return doc
    doc = ContentDocument(id=document_id, owner_type="platform", owner_id="platform",
                          document_type=document_id, title=document_id.replace("doc_", "").replace("_", " ").title(),
                          status="published", data={"sections": []})
    db.add(doc)
    db.flush()
    return doc
@router.get("/cms/documents")
def cms_documents(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """List the platform's content documents.

    Read-only, and permissioned like every other CMS route: this used to seed
    the twelve platform pages as a side effect, so a GET inserted rows and any
    crawler or prefetcher could mutate content. Seeding now happens once at
    startup; a read never writes.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        docs = db.scalars(select(ContentDocument).where(ContentDocument.owner_type == "platform")).all()
        return {"documents": [_document_json(d) for d in docs]}


                                                                                                                                                              
                                                                                                                                                                      
@router.get("/cms/document")
def cms_document(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    """One document with its recent version history.

    Read-only: an unknown id returns 404 instead of being created on the spot,
    and the handler no longer commits, so a GET cannot write.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        doc = db.get(ContentDocument, id)
        if doc is None:
            raise HTTPException(404, "Document not found")
        versions = db.scalars(select(ContentVersion).where(ContentVersion.document_id == doc.id)
                              .order_by(ContentVersion.version.desc()).limit(20)).all()
        document_data = _document_json(doc)
        return {"document": document_data,
                "versions": [{"id": v.id, "version": v.version, "status": v.status, "note": v.note,
                              "createdBy": v.created_by, "createdAt": iso(v.created_at)} for v in versions]}


@router.patch("/cms/document")
def cms_save_document(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: DocumentIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        doc = _ensure_document(db, payload.id)
        draft = _cms_draft(db, doc.id)
        _assert_cms_revision(draft, payload.expectedVersion)
        base_data = (draft.data if draft is not None else doc.data) or {}
        saved_data = _merge_cms_data(base_data, payload.data or {})
        if payload.title is not None:
            saved_data["__title"] = payload.title.strip()[:200]
            doc.title = payload.title.strip()[:200]
        for previous_draft in db.scalars(select(ContentVersion).where(
            ContentVersion.document_id == doc.id, ContentVersion.status == "draft",
        )).all():
            previous_draft.status = "superseded"
        doc.data = saved_data
        doc.status = "published"
        doc.updated_at = now()
        doc.updated_by = staff.email
        version = len(db.scalars(select(ContentVersion).where(ContentVersion.document_id == doc.id)).all()) + 1
        db.add(ContentVersion(id=new_id("ver"), document_id=doc.id, version=version,
                              status="published", data=saved_data, note=payload.note or "Saved",
                              created_by=staff.email))
        audit(db, "admin", staff.email, "cms.save", doc.id, "live")
        db.commit()
        document_data = _document_json(doc)
        document_data["data"] = saved_data
        document_data["title"] = str(saved_data.get("__title") or doc.title)
        return {"document": document_data}


@router.get("/media")
def media(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
          q: str = Query(""), kind: str = Query(""), origin: str = Query(""),
          unused: bool = Query(False)):
    """The library: every file in the platform, searchable and traceable."""
    from core import media_usage

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "media.manage")
        sync_pending_media(db)
        rows = db.scalars(select(MediaAsset).where(MediaAsset.owner_type == "platform")
                          .order_by(MediaAsset.created_at.desc())).all()
        usage = media_usage(db)
        needle = (q or "").strip().lower()
        selected = []
        for asset in rows:
            if kind and asset.kind != kind:
                continue
            if origin:
                where = (asset.origin_page or "").lower()
                if origin == "unused":
                    if usage.get(asset.id):
                        continue
                elif origin not in where:
                    continue
            if needle:
                haystack = " ".join([asset.label or "", asset.alt or "", asset.folder or "",
                                     asset.origin_page or "", " ".join(asset.tags or [])]).lower()
                if needle not in haystack:
                    continue
            if unused and usage.get(asset.id):
                continue
            selected.append(asset)
        return {
            "assets": [{**media_json(m), "usedBy": usage.get(m.id, [])} for m in selected],
            "counts": {"total": len(rows), "shown": len(selected),
                       "unused": sum(1 for m in rows if not usage.get(m.id))},
            "storage": storage_info()["provider"], "storageInfo": storage_info(),
        }


@router.post("/media")
def add_media(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: MediaIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "media.manage")
        if payload.kind not in {"image", "video"}:
            raise HTTPException(422, "Media kind must be image or video")
        if not is_safe_media_url(payload.url, allow_empty=False):
            raise HTTPException(422, "Media URL must be a local path or HTTPS URL")
        from core import find_media_by_hash, url_hash
        digest = url_hash(payload.url)
        already = find_media_by_hash(db, digest)
        if already is not None:
            return {"asset": media_json(already), "duplicate": True, "reused": True}
        asset = MediaAsset(id=new_id("med"), owner_type="platform", owner_id="platform",
                           kind=payload.kind, url=payload.url, alt=payload.alt, folder=payload.folder,
                           public_id=payload.publicId, width=payload.width, height=payload.height,
                           label=(payload.label or payload.alt or payload.url)[:200],
                           tags=list(payload.tags or []),
                           origin_page=(payload.originPage or payload.folder or "")[:40],
                           origin_section=(payload.originSection or "")[:60],
                           content_hash=digest)
        db.add(asset)
        audit(db, "admin", staff.email, "media.add", payload.folder, payload.url[:120])
        db.commit()
        return {"asset": media_json(asset)}


@router.post("/media/upload")
async def upload_media(
    request: Request,
    session: Optional[str] = Query(None),
    x_session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    file: UploadFile = File(...),
    kind: str = Form("image"),
    alt: str = Form(""),
    folder: str = Form("platform"),
    label: str = Form(""),
    origin_page: str = Form(""),
    origin_section: str = Form(""),
    tags: str = Form(""),
):
    """Local-disk upload fallback for MVP deployments without Cloudinary."""
    with SessionLocal() as db:
        staff = require_staff(db, session or x_session, "admin")
        require_permission(staff, "media.manage")
        if kind not in {"image", "video"}:
            raise HTTPException(422, "Upload kind must be image or video")
        content = await file.read(20 * 1024 * 1024 + 1)
        if not content or len(content) > 20 * 1024 * 1024:
            raise HTTPException(400, "Upload must be between 1 byte and 20 MB")
        validate_media_upload(content, file.filename or "asset", kind)
        # Identity is the bytes. Upload the same picture twice and the second
        # call answers with the file that is already in the library.
        from core import content_hash, find_media_by_hash
        digest = content_hash(content)
        already = find_media_by_hash(db, digest)
        if already is not None:
            return {"asset": media_json(already), "duplicate": True, "reused": True,
                    "storage": storage_info()["provider"], "storageInfo": storage_info()}
        url, public_id, storage = upload_media_blob(content, file.filename or "asset", kind)
        if url.startswith("/"):
            url = f"{str(request.base_url).rstrip('/')}{url}"
        asset = MediaAsset(
            id=new_id("med"), owner_type="platform", owner_id="platform",
            kind=kind, url=url,
            public_id=public_id, alt=alt[:300], folder=folder[:80], bytes=len(content),
            label=(label or alt or (file.filename or ""))[:200],
            tags=[tag.strip() for tag in (tags or "").split(",") if tag.strip()],
            origin_page=(origin_page or folder or "")[:40],
            origin_section=(origin_section or "")[:60],
            content_hash=digest,
        )
        db.add(asset)
        audit(db, "admin", staff.email, "media.upload", folder, public_id)
        db.commit()
        return {"asset": media_json(asset), "storage": storage, "storageInfo": storage_info(storage)}


@router.delete("/media")
def remove_media(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "media.manage")
        asset = db.get(MediaAsset, str(payload.get("id")))
        if not asset:
            raise HTTPException(404, "Media not found")
        # A file a page points at is not deletable; the reference would break.
        from core import media_usage_for
        uses = media_usage_for(db, asset.id)
        if uses and not bool(payload.get("force")):
            raise HTTPException(409, {
                "detail": "This file is still in use. Remove it from those places first, or send force=true.",
                "usedBy": uses,
            })
        cleanup = remove_media_blob(asset)
        db.delete(asset)
        db.commit()
        return {"removed": str(payload.get("id")), "cleanup": cleanup}


# ── Promotions ─────────────────────────────────────────────────────────────

@router.get("/promotions")
def promotions(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        rows = db.scalars(select(FlashSale).order_by(FlashSale.starts_at.desc())).all()
        return {"sales": [_sale_json(db, s) for s in rows],
                "products": [{"id": p["id"], "title": p["title"], "price": p["price"],
                              "merchantName": p.get("merchantName", "")} for p in all_products(db)[:60]]}


@router.get("/promotions/{sale_id}")
def promotion_detail(sale_id: str, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """One sale, with every product-level setting, and the catalogue to add from."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        sale = db.get(FlashSale, sale_id)
        if not sale:
            raise HTTPException(404, "That promotion does not exist")
        catalogue = all_products(db)
        in_sale = {i.product_id for i in db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()}
        return {
            "sale": _sale_json(db, sale),
            "catalogue": [
                {"id": p["id"], "title": p["title"], "price": p["price"], "image": p.get("image", ""),
                 "department": p.get("categoryName") or p.get("category") or "",
                 "inSale": p["id"] in in_sale}
                for p in catalogue
            ],
        }


class SaleItemIn(BaseModel):
    productIds: Optional[list[str]] = None
    discountPercent: Optional[float] = None
    salePrice: Optional[float] = None
    label: Optional[str] = None
    quantityLimit: Optional[int] = None
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None


@router.post("/promotions/{sale_id}/items")
def add_promotion_items(sale_id: str, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                        payload: SaleItemIn = Body(...)):
    """Add products to a sale, in bulk, with one discount to start from.

    Each product is then its own row, so it can be given its own label, its own
    percentage and its own drop time afterwards without touching the others.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        sale = db.get(FlashSale, sale_id)
        if not sale:
            raise HTTPException(404, "That promotion does not exist")
        wanted = [str(pid) for pid in (payload.productIds or []) if pid]
        if not wanted:
            raise HTTPException(400, "Choose at least one product")
        existing = {i.product_id for i in db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()}
        order = len(existing)
        added = 0
        for product_id in wanted:
            if product_id in existing:
                continue
            product = find_product(db, product_id)
            if not product:
                continue
            list_price = float(product.get("price") or 0)
            percent = float(payload.discountPercent or 0)
            sale_price = float(payload.salePrice or 0)
            if not sale_price and percent and list_price:
                sale_price = round(list_price * (1 - percent / 100), 2)
            if sale_price and list_price:
                percent = round((1 - sale_price / list_price) * 100)
            db.add(FlashSaleItem(
                id=new_id("fsi"), sale_id=sale.id, product_id=product_id,
                merchant_id=product.get("merchantId", ""), sale_price=sale_price,
                quantity_limit=int(payload.quantityLimit or 0),
                label=str(payload.label or "")[:40], discount_percent=percent,
                starts_at=parse(payload.startsAt, None) if payload.startsAt else None,
                ends_at=parse(payload.endsAt, None) if payload.endsAt else None,
                position=order + added,
            ))
            existing.add(product_id)
            added += 1
        audit(db, "admin", staff.email, "promotion.items.add", sale.name, f"{added} products")
        db.commit()
        return {"added": added, "sale": _sale_json(db, sale)}


@router.patch("/promotions/{sale_id}/items/{item_id}")
def update_promotion_item(sale_id: str, item_id: str, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                          payload: SaleItemIn = Body(...)):
    """Change one product inside the sale: its label, its price, its own clock."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        item = db.get(FlashSaleItem, item_id)
        if not item or item.sale_id != sale_id:
            raise HTTPException(404, "That product is not in this promotion")
        product = find_product(db, item.product_id) or {}
        list_price = float(product.get("price") or 0)
        if payload.salePrice is not None:
            item.sale_price = float(payload.salePrice)
            if list_price:
                item.discount_percent = round((1 - item.sale_price / list_price) * 100)
        if payload.salePrice is None and payload.discountPercent is not None:
            item.discount_percent = float(payload.discountPercent)
            if list_price:
                item.sale_price = round(list_price * (1 - item.discount_percent / 100), 2)
        if payload.label is not None:
            item.label = str(payload.label)[:40]
        if payload.quantityLimit is not None:
            item.quantity_limit = int(payload.quantityLimit)
        if payload.startsAt is not None:
            item.starts_at = parse(payload.startsAt, None) if payload.startsAt else None
        if payload.endsAt is not None:
            item.ends_at = parse(payload.endsAt, None) if payload.endsAt else None
        audit(db, "admin", staff.email, "promotion.item.update", item.product_id, f"{item.sale_price}")
        db.commit()
        return {"sale": _sale_json(db, db.get(FlashSale, sale_id))}


@router.delete("/promotions/{sale_id}/items/{item_id}")
def remove_promotion_item(sale_id: str, item_id: str, session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        item = db.get(FlashSaleItem, item_id)
        if not item or item.sale_id != sale_id:
            raise HTTPException(404, "That product is not in this promotion")
        product_id = item.product_id
        db.delete(item)
        audit(db, "admin", staff.email, "promotion.item.remove", product_id, sale_id)
        db.commit()
        return {"removed": product_id, "sale": _sale_json(db, db.get(FlashSale, sale_id))}


@router.post("/promotions")
def create_promotion(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: PromotionIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        if not payload.name:
            raise HTTPException(400, "A promotion needs a name")
        sale = FlashSale(
            id=payload.id or new_id("sale"), name=payload.name,
            headline=payload.headline or "",
            banner_url=payload.bannerUrl or "",
            starts_at=parse(payload.startsAt, now()),
            ends_at=parse(payload.endsAt, now() + timedelta(days=7)),
            status=payload.status or "draft", owner_type="platform", owner_id="platform",
        )
        if payload.id:
            existing = db.get(FlashSale, payload.id)
            if existing:
                for field in ("name", "headline", "banner_url", "starts_at", "ends_at", "status"):
                    setattr(existing, field, getattr(sale, field))
                db.query(FlashSaleItem).filter(FlashSaleItem.sale_id == sale.id).delete()
                sale = existing
            else:
                db.add(sale)
        else:
            db.add(sale)
        for index, item in enumerate(payload.items or []):
            product = find_product(db, str(item.get("productId", ""))) or {}
            list_price = float(product.get("price") or 0)
            sale_price = float(item.get("salePrice") or 0)
            # A percentage can be sent instead of a price; the price is what the
            # storefront reads, so it is always derived and stored.
            percent = float(item.get("discountPercent") or 0)
            if not sale_price and percent and list_price:
                sale_price = round(list_price * (1 - percent / 100), 2)
            if sale_price and list_price:
                percent = round((1 - sale_price / list_price) * 100)
            db.add(FlashSaleItem(
                id=new_id("fsi"), sale_id=sale.id,
                product_id=item.get("productId", ""),
                merchant_id=(product or {}).get("merchantId", ""),
                sale_price=sale_price,
                quantity_limit=int(item.get("quantityLimit") or 0),
                label=str(item.get("label") or "")[:40],
                discount_percent=percent,
                starts_at=parse(item.get("startsAt"), None) if item.get("startsAt") else None,
                ends_at=parse(item.get("endsAt"), None) if item.get("endsAt") else None,
                position=int(item.get("position") if item.get("position") is not None else index),
                featured=bool(item.get("featured")),
            ))
        audit(db, "admin", staff.email, "promotion.save", sale.name, sale.status)
        db.commit()
        return {"sale": _sale_json(db, sale)}


@router.delete("/promotions")
def delete_promotion(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "promotions.manage")
        sale = db.get(FlashSale, str(payload.get("id")))
        if not sale:
            raise HTTPException(404, "Promotion not found")
        db.query(FlashSaleItem).filter(FlashSaleItem.sale_id == sale.id).delete()
        db.delete(sale)
        audit(db, "admin", staff.email, "promotion.delete", sale.name, "")
        db.commit()
        return {"removed": str(payload.get("id"))}


# ── Payments and payouts ───────────────────────────────────────────────────

@router.get("/payments")
def payments(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "payments.view")
        orders = [_order_row(db, r) for r in db.scalars(select(Order).order_by(Order.placed_at.desc())).all()
                  if str((r.data or {}).get("channel") or "").lower() == "marketplace"]
        paid_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                       and o.get("fulfillment") != "cancelled"]
        gross = round(sum(o["total"] for o in paid_orders), 2)
        commission = round(sum(o["commission"] for o in paid_orders), 2)
        return {
            "transactions": [{"id": f"txn_{o['id']}", "orderId": o["id"], "number": o["number"],
                              "placedAt": o["placedAt"], "merchantId": o["merchantId"],
                              "merchantName": o["merchantName"], "customer": o["customer"]["name"],
                              "amount": o["total"], "commission": o["commission"], "channel": o["channel"],
                              "status": o["payment"], "method": "Not connected"} for o in paid_orders],
            "totals": {"gross": gross, "commission": commission, "merchantNet": round(gross - commission, 2),
                       "refunds": 0.0, "net": gross,
                       "authorized": 0.0,
                       "settled": round(sum(o["total"] for o in paid_orders if o["payment"] == "settled"), 2)},
            "provider": "pending-configuration",
            "message": "The payment provider is not connected. Amounts reflect recorded paid marketplace states only; this console does not initiate charges, refunds or transfers.",
        }


@router.get("/payouts")
def payouts(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")

        require_permission(staff, "payouts.view")
        stored = db.scalars(select(Payout)).all()
        rows = [{"id": p.id, "merchantId": p.merchant_id,
                 "merchantName": (find_merchant(db, p.merchant_id) or {}).get("name", p.merchant_id),
                 "period": p.period, "orders": p.orders, "gross": p.gross, "commission": p.commission,
                 "net": p.net, "status": p.status, "date": p.date, "method": p.method} for p in stored]
        return {"payouts": rows,
                "totals": {"pending": round(sum(r["net"] for r in rows if r["status"] == "pending"), 2),
                           "paid": round(sum(r["net"] for r in rows if r["status"] == "paid"), 2),
                           "gross": round(sum(r["gross"] for r in rows), 2),
                           "commission": round(sum(r["commission"] for r in rows), 2)},
                "message": "No payout estimates are generated from orders. A connected payout provider is required to confirm transfers or mark a payout paid."}


@router.patch("/payouts")
def update_payout(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: PayoutPatch = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "payouts.view")
        raise HTTPException(409, "Payout updates require a verified payout-provider flow. No payout record was changed.")


# ── Roles, staff and audit ─────────────────────────────────────────────────

@router.get("/staff")
def staff_list(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")

        require_permission(staff, "settings.manage")
        rows = db.scalars(select(StaffUser).where(StaffUser.subject_type == "admin")).all()
        return {"staff": [{"id": s.id, "name": s.name, "email": s.email, "role": s.role,
                           "permissions": s.permissions, "protected": bool(getattr(s, "is_protected", False)),
                           "createdAt": iso(s.created_at)} for s in rows],
                "roles": [{"role": role, "permissions": perms} for role, perms in ROLE_PERMISSIONS.items()]}


@router.post("/staff")
def staff_save(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: StaffIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "settings.manage")
        role = payload.role
        if role is not None and role not in ROLE_PERMISSIONS:
            raise HTTPException(400, "Choose a role from the available role list")
        allowed_permissions = {permission for values in ROLE_PERMISSIONS.values() for permission in values}
        if payload.permissions is not None and not set(payload.permissions).issubset(allowed_permissions):
            raise HTTPException(400, "One or more permissions are not recognized")
        if payload.id:
            row = db.get(StaffUser, payload.id)
            if not row:
                raise HTTPException(404, "Team member not found")
            if row.subject_type != "admin" or row.subject_id != "platform":
                raise HTTPException(404, "Team member not found")
            if getattr(row, "is_protected", False):
                # The founding account keeps the owner role and full access for as
                # long as it exists. Nobody can downgrade it, strip its permissions
                # or take it over; only its own holder may change its name or
                # password. Removal is refused outright in the delete route.
                if payload.role is not None and role != "owner":
                    raise HTTPException(403, "The founding owner account must keep the owner role.")
                if payload.permissions is not None and "*" not in payload.permissions:
                    raise HTTPException(403, "The founding owner account must keep full platform access.")
                if payload.id != staff.id and (payload.password or payload.name):
                    raise HTTPException(403, "Only this account can change its own name or password.")
            role = role or row.role
            if role not in ROLE_PERMISSIONS:
                raise HTTPException(400, "This team member has an unsupported role")
            if payload.permissions is not None and "*" in payload.permissions and (staff.role != "owner" or role != "owner"):
                raise HTTPException(403, "Full platform access is reserved for an owner role")
            if payload.id == staff.id and payload.role is not None and role != staff.role:
                raise HTTPException(400, "You cannot change your own role")
        else:
            if not payload.email:
                raise HTTPException(400, "An email is required")
            email = payload.email.strip().lower()
            if db.scalar(select(StaffUser.id).where(StaffUser.email == email)):
                raise HTTPException(409, "A team account with that email already exists")
            if not payload.password or len(payload.password) < 12:
                raise HTTPException(400, "Use a password with at least 12 characters")
            if role == "owner" and staff.role != "owner":
                raise HTTPException(403, "Only an owner can grant the owner role")
            if payload.permissions is not None and "*" in payload.permissions and role != "owner":
                raise HTTPException(403, "Full platform access is reserved for an owner role")
            row = StaffUser(id=new_id("stf"), subject_type="admin", subject_id="platform",
                            name=payload.name or email, email=email,
                            password_hash="", role=role or "admin", permissions=[])
            db.add(row)
        if row.role == "owner" and staff.role != "owner":
            raise HTTPException(403, "Only an owner can manage an owner account")
        if payload.name:
            row.name = payload.name
        if payload.role:
            row.role = role
            row.permissions = payload.permissions if payload.permissions is not None else permissions_for(role)
        elif payload.permissions is not None:
            row.permissions = payload.permissions
        if payload.password:
            if len(payload.password) < 12:
                raise HTTPException(400, "Use a password with at least 12 characters")
            from core import hash_password
            row.password_hash = hash_password(payload.password)
        if not row.password_hash:
            raise HTTPException(400, "Set a password for this team member")
        audit(db, "admin", staff.email, "staff.save", row.email, row.role)
        db.commit()
        return {"staff": {"id": row.id, "name": row.name, "email": row.email, "role": row.role,
                          "permissions": row.permissions}}


@router.delete("/staff")
def staff_delete(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "settings.manage")
        row = db.get(StaffUser, str(payload.get("id")))
        if not row:
            raise HTTPException(404, "Team member not found")
        if row.subject_type != "admin" or row.subject_id != "platform":
            raise HTTPException(404, "Team member not found")
        if row.email == staff.email:
            raise HTTPException(400, "You cannot remove your own account")
        if getattr(row, "is_protected", False):
            # Deliberately checked before the owner rule: this account is not
            # deletable from here by anyone, including another owner. The attempt
            # is recorded and committed before the refusal, so it leaves a trace.
            audit(db, "admin", staff.email, "staff.delete.blocked", row.email,
                  "protected founding account")
            db.commit()
            raise HTTPException(403, "This is the founding owner account. It cannot be removed from the platform.")
        if row.role == "owner" and staff.role != "owner":
            raise HTTPException(403, "Only an owner can remove an owner account")
        db.delete(row)
        audit(db, "admin", staff.email, "staff.delete", row.email, "")
        db.commit()
        return {"removed": str(payload.get("id"))}


@router.get("/audit")
def audit_log(session: Optional[str] = Header(None, alias="X-Ferix-Session"), limit: int = 100):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "settings.manage")
        rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(max(1, min(500, limit)))).all()
        return {"events": [{"id": r.id, "actorType": r.actor_type, "actorId": r.actor_id,
                            "action": r.action, "target": r.target, "detail": r.detail,
                            "at": iso(r.created_at)} for r in rows]}

# ── CMS: pages of sections ─────────────────────────────────────────────────
# The storefront is a document per page, and each document holds an ordered list
# of sections. These four endpoints are what the CMS reads and writes: the pages
# list, one page with its sections, and immediate live saves.


class CmsPageIn(BaseModel):
    id: str
    title: Optional[str] = None
    sections: Optional[list] = None
    # Pages that draw a list of their own (Explore) own a set of controls that is
    # not a stack of sections: a heading, how many products per page, the sort,
    # and the four named bands the page is built from.
    settings: Optional[dict] = None
    expectedVersion: Optional[int] = None


# ── The Explore list ───────────────────────────────────────────────────────
# Explore is not a stack of sections. It is a fixed shape — a heading, a search
# box, then four named bands — so it gets its own small contract rather than
# pretending to be a page of blocks. The four names below are the bands the page
# actually draws, in the order it draws them.
EXPLORE_BLOCKS: list[tuple[str, str, str]] = [
    ("top_pick", "Top pick", "Popular"),
    ("categories", "Shop by", "Categories"),
    ("recommendation", "For you", "Recommendation"),
    ("results", "", "All products"),
]

EXPLORE_SORTS = {"relevance", "best", "new", "price-asc", "price-desc", "rating"}


def _explore_defaults() -> dict:
    return {
        "heading": "Explore",
        "intro": "",
        "perPage": 24,
        "defaultSort": "relevance",
        "showFilters": True,
        "blocks": [
            {"id": bid, "label": label, "title": title, "visible": True, "position": index + 1}
            for index, (bid, label, title) in enumerate(EXPLORE_BLOCKS)
        ],
    }


def clean_explore_settings(incoming) -> dict:
    """Validate Explore's own controls, keeping any band the caller leaves out.

    A band is never dropped because the form forgot to send it: the stored order,
    label and title are carried forward and only the fields actually supplied are
    replaced. Otherwise a half-filled form would silently delete a band from the
    shop.
    """
    if not isinstance(incoming, dict):
        return _explore_defaults()
    cleaned = _explore_defaults()

    heading = str(incoming.get("heading", "") or "").strip()
    if len(heading) > 60:
        raise HTTPException(422, "The Explore heading must be 60 characters or fewer")
    cleaned["heading"] = heading or "Explore"

    intro = str(incoming.get("intro", "") or "").strip()
    if len(intro) > 160:
        raise HTTPException(422, "The line under the heading must be 160 characters or fewer")
    cleaned["intro"] = intro

    try:
        per_page = int(incoming.get("perPage") or 24)
    except (TypeError, ValueError):
        raise HTTPException(422, "Products per page must be a number")
    if per_page < 4 or per_page > 120:
        raise HTTPException(422, "Products per page must be between 4 and 120")
    cleaned["perPage"] = per_page

    sort = str(incoming.get("defaultSort") or "relevance").strip().lower()
    cleaned["defaultSort"] = sort if sort in EXPLORE_SORTS else "relevance"
    cleaned["showFilters"] = bool(incoming.get("showFilters", True))

    supplied = incoming.get("blocks")
    if isinstance(supplied, list):
        by_id = {str(row.get("id") or ""): row for row in supplied if isinstance(row, dict)}
        merged = []
        for default in cleaned["blocks"]:
            row = by_id.get(default["id"], {})
            label = str(row.get("label", default["label"]) or "").strip()
            title = str(row.get("title", default["title"]) or "").strip()
            if len(label) > 40 or len(title) > 60:
                raise HTTPException(422, "A block label or title is too long")
            default = dict(default)
            default["label"] = label
            default["title"] = title
            default["visible"] = bool(row.get("visible", True))
            try:
                default["position"] = int(row.get("position") or default["position"])
            except (TypeError, ValueError):
                pass
            merged.append(default)
        # Order is whatever the console sent, renumbered so positions stay clean.
        merged.sort(key=lambda row: row["position"])
        for index, row in enumerate(merged):
            row["position"] = index + 1
        cleaned["blocks"] = merged
    return cleaned


class PageCreate(BaseModel):
    title: str
    document_type: str


def _section_summary(section: dict, index: int) -> dict:
    return {
        "id": section.get("id"),
        "name": section.get("name") or section.get("type") or "",
        "type": section.get("type"),
        "position": section.get("position", index + 1),
        "visible": bool(section.get("visible", True)),
    }


def _ordered_sections(document) -> list:
    sections = (document.data or {}).get("sections") or []
    return sorted(sections, key=lambda s: s.get("position", 0))


#: What each page is, in words a shopper would recognise, and where it lives.
PAGE_PATHS = {
    "marketplace_home": "/",
    "marketplace_explore": "/browse",
    "marketplace_store": "/store/<seller>",
    "marketplace_product": "/product/<item>",
    "marketplace_about": "/about",
    "marketplace_contact": "/contact",
    "marketplace_faq": "/faq",
    "marketplace_help": "/help",
    "marketplace_returns": "/returns",
    "marketplace_shipping": "/shipping-policy",
    "marketplace_privacy": "/privacy",
    "marketplace_terms": "/terms",
}


def _page_summary(document) -> dict:
    sections = _ordered_sections(document)
    # The kind tells the CMS list whether a page is built from sections
    # (managed) or edited as text fields (information). Legacy documents
    # with no kind default to managed, which is what they were.
    data = document.data or {}
    kind = str(data.get("kind") or "managed").lower()
    if kind not in ("managed", "information", "listing"):
        kind = "managed"
    # Explore draws four named bands that live in its own settings rather than in
    # sections. Counting only sections made the page read "0 blocks" while the
    # shop showed a top pick, departments, a recommendation and a grid.
    block_count = len(sections)
    block_visible = sum(1 for s in sections if s.get("visible", True))
    return {
        "id": document.id,
        "title": document.title,
        "documentType": document.document_type,
        "path": PAGE_PATHS.get(document.document_type, ""),
        "kind": kind,
        "status": document.status,
        "sectionCount": block_count,
        "visibleCount": block_visible,
        "sections": [_section_summary(s, i) for i, s in enumerate(sections)],
        # The whole document data is returned so an information page's
        # content fields reach the editor. Sections-only pages ignore it.
        "data": data,
    }


# ── Sections as rows ───────────────────────────────────────────────────────
# The editor, the product form and the integrity report all read the same
# projection: the sections of a page, materialised from its documents.


def _section_row_json(row) -> dict:
    """One section row, in the shape both consoles read."""
    return {"documentId": row.document_id, "sectionId": row.section_id, "id": row.section_id,
            "status": row.status, "documentType": row.document_type, "type": row.type,
            "name": row.name, "slug": row.section_id, "description": row.type,
            "position": row.position, "sort_order": row.position,
            "visible": row.visible, "is_active": row.visible,
            "selectionMode": row.selection_mode, "source": row.source,
            "presentation": row.presentation, "version": row.version,
            "settings": row.settings or {},
            "updatedAt": iso(row.updated_at) if row.updated_at else None}


@router.get("/cms/sections")
def cms_sections(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                 document_id: Optional[str] = Query(None),
                 status: Optional[str] = Query(None)):
    """Every section on every page, as a row, rebuilt from the documents first."""
    from core import ContentDocument, Section, sync_all_sections, sync_document_sections

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        if document_id:
            document = db.get(ContentDocument, document_id)
            if not document:
                raise HTTPException(404, "That page does not exist")
            sync_document_sections(db, document)
        else:
            sync_all_sections(db)
        db.commit()

        query = select(Section)
        if document_id:
            query = query.where(Section.document_id == document_id)
        if status:
            query = query.where(Section.status == status)
        rows = db.scalars(query.order_by(Section.document_id, Section.status,
                                         Section.position)).all()
        return {"sections": [_section_row_json(row) for row in rows], "count": len(rows)}


@router.post("/cms/sections")
def cms_section_create(payload: dict,
                       session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Add a section to a live page, then re-index it."""
    from cms_sections import normalize_section, validate_section
    from core import ContentDocument, ContentVersion, audit, new_id, sync_document_sections

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")

        document_id = str((payload or {}).get("document_id") or "").strip()
        document = db.get(ContentDocument, document_id) if document_id else None
        if not document:
            raise HTTPException(404, "That page does not exist")

        data = dict(document.data or {})
        sections = [dict(row) for row in (data.get("sections") or []) if isinstance(row, dict)]

        raw = dict((payload or {}).get("settings") or {})
        section_type = str((payload or {}).get("type") or raw.get("type") or "").strip()
        if not section_type:
            raise HTTPException(422, "A new section needs a type.")
        try:
            position = int((payload or {}).get("position")
                           or (max([int(row.get("position") or 0) for row in sections], default=0) + 1))
        except (TypeError, ValueError):
            position = len(sections) + 1
        raw.update({"id": str((payload or {}).get("section_id") or new_id("sec")),
                    "type": section_type,
                    "name": str((payload or {}).get("name") or section_type),
                    "position": position})
        section = normalize_section(raw)
        try:
            validate_section(section)
        except ValueError as error:
            raise HTTPException(422, str(error))

        sections.append(section)
        data["sections"] = sections
        document.data = data
        document.status = "published"
        latest = db.scalar(select(ContentVersion.version).where(
            ContentVersion.document_id == document.id).order_by(ContentVersion.version.desc()))
        db.add(ContentVersion(id=new_id("ver"), document_id=document.id, version=int(latest or 0) + 1,
                              status="published", data=data, note="Section added",
                              created_by=str(getattr(staff, "email", "") or getattr(staff, "id", ""))))
        db.flush()
        sync_document_sections(db, document)
        audit(db, "staff", str(getattr(staff, "email", "") or ""), "cms.section.create",
              target=f"{document.id}:{section.get('id')}", detail=section_type)
        db.commit()
        return {"section": section, "documentId": document.id, "savedTo": "live"}


@router.delete("/cms/sections")
def cms_section_remove(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                       document_id: str = Query(...), section_id: str = Query(...),
                       purge_placements: bool = Query(True)):
    """Remove a section from the page and from its index, with its placements."""
    from core import ContentDocument, ContentVersion, SectionPlacement, audit, new_id, sync_document_sections

    def without(data):
        kept = [row for row in ((data or {}).get("sections") or [])
                if not (isinstance(row, dict) and str(row.get("id") or "") == section_id)]
        merged = dict(data or {})
        merged["sections"] = kept
        return merged

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, document_id)
        if not document:
            raise HTTPException(404, "That page does not exist")

        placements = db.scalars(select(SectionPlacement).where(
            SectionPlacement.document_id == document_id,
            SectionPlacement.section_id == section_id)).all()
        if placements and not purge_placements:
            return {"removed": False, "placements": len(placements),
                    "detail": "That section still holds products; pass purge_placements=true to remove them with it."}

        for row in placements:
            db.delete(row)
        document.data = without(document.data)
        document.status = "published"
        latest = db.scalar(select(ContentVersion.version).where(
            ContentVersion.document_id == document.id).order_by(ContentVersion.version.desc()))
        db.add(ContentVersion(id=new_id("ver"), document_id=document.id, version=int(latest or 0) + 1,
                              status="published", data=document.data, note="Section removed",
                              created_by=str(getattr(staff, "email", "") or "")))
        db.flush()
        sync_document_sections(db, document)
        audit(db, "staff", str(getattr(staff, "email", "") or ""), "cms.section.remove",
              target=f"{document_id}:{section_id}", detail=f"{len(placements)} placement(s)")
        db.commit()
        return {"removed": True, "placementsRemoved": len(placements)}


@router.get("/cms/integrity")
def cms_integrity(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Sections that exist, and placements that no longer point at one."""
    from core import Section, SectionPlacement, orphan_placements, sync_all_sections

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        totals = sync_all_sections(db)
        db.commit()
        orphans = orphan_placements(db)
        return {"ok": not orphans, "orphanPlacements": orphans,
                "counts": {"documents": totals["documents"],
                           "sections": len(db.scalars(select(Section)).all()),
                           "placements": len(db.scalars(select(SectionPlacement)).all())},
                "sync": totals}


@router.post("/cms/integrity/prune")
def cms_integrity_prune(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                        dry_run: bool = Query(True)):
    """Delete product placements whose section no longer exists.

    A dry run by default: the report comes back first, and only an explicit
    dry_run=false writes. Every removal is audit-logged, so a cleanup is a
    recorded decision rather than a hand-typed DELETE.
    """
    from core import audit, delete_orphan_placements, sync_all_sections

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        sync_all_sections(db)
        db.flush()
        result = delete_orphan_placements(db, dry_run=dry_run)
        if not dry_run:
            audit(db, "staff", str(getattr(staff, "email", "") or ""),
                  "cms.placements.prune", target="section_placements",
                  detail=f"{result['count']} orphan placement(s)")
        db.commit()
        return result


@router.patch("/cms/sections")
def cms_section_update(payload: dict,
                       session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Save one section immediately, and nothing else.

    The page editor sends only one section's fields, so unrelated sections cannot
    overwrite each other. Version rows remain history, not a publish gate.
    """
    from cms_sections import validate_section
    from core import (ContentDocument, apply_section_update, audit,
                      sync_document_sections)

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")

        document_id = str((payload or {}).get("document_id") or "").strip()
        section_id = str((payload or {}).get("section_id") or "").strip()
        fields = (payload or {}).get("fields") or {}
        if not document_id or not section_id or not isinstance(fields, dict):
            raise HTTPException(422, "Send document_id, section_id and the fields to change.")

        document = db.get(ContentDocument, document_id)
        if not document:
            raise HTTPException(404, "That page does not exist")

        from core import ContentVersion, new_id

        draft = _cms_draft(db, document.id)
        base = dict((draft.data if draft is not None else document.data) or {})
        result = apply_section_update(base, section_id, fields)
        if not result["found"]:
            raise HTTPException(404, "That section is not on this page")

        try:
            validate_section(result["section"])
        except ValueError as error:
            raise HTTPException(422, str(error))

        base["sections"] = result["sections"]
        for previous_draft in db.scalars(select(ContentVersion).where(
            ContentVersion.document_id == document.id, ContentVersion.status == "draft",
        )).all():
            previous_draft.status = "superseded"
        document.data = base
        document.status = "published"
        latest = db.scalar(select(ContentVersion.version).where(
            ContentVersion.document_id == document.id).order_by(ContentVersion.version.desc()))
        saved_version = ContentVersion(id=new_id("ver"), document_id=document.id,
                                       version=int(latest or 0) + 1, status="published", data=base,
                                       note="Section saved",
                                       created_by=str(getattr(staff, "email", "") or ""))
        db.add(saved_version)
        db.flush()
        sync_document_sections(db, document)
        audit(db, "staff", str(getattr(staff, "email", "") or ""), "cms.section.update",
              target=f"{document.id}:{section_id}", detail="live")
        db.commit()
        return {"section": result["section"], "documentId": document.id,
                "savedTo": "live", "version": int(saved_version.version or 0),
                "published": True}


@router.get("/cms/section-types")
def cms_section_types(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                      document_type: Optional[str] = Query(None)):
    """The add-section palette, and what each kind of section can be set up with.

    The CMS's own menu is served by the backend, so the buttons an operator sees,
    the sources they can choose and the fields the product form opens all come
    from the same contract the storefront resolves.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        from cms_sections import (CARD_DISPLAY_FIELDS, REQUIREMENT_LIBRARY, REQUIREMENT_SETS,
                                  SECTION_FIELDS, section_fields)
        return {
            "palette": palette_for(document_type or ""),
            "selectionModes": list(SELECTION_MODES),
            "presentations": list(PRESENTATIONS),
            "automaticSources": [
                {"value": key, "label": value["label"], "hint": value["hint"],
                 "config": value["config"]}
                for key, value in AUTOMATIC_SOURCES.items()
            ],
            # Readable, never offered. Kept visible so an operator can see why an
            # older section behaves the way it does.
            "legacySources": list(LEGACY_SOURCES),
            "flashSaleDefaults": FLASH_SALE_DEFAULTS,
            "productConfigPresets": PRODUCT_CONFIG_PRESETS,
            "allSources": list(ALL_SOURCES),
            # The editor renders sections from these, so a field added here
            # appears in the console with the right control and no frontend change.
            "sectionFields": {name: section_fields({"type": name}) for name in SECTION_FIELDS},
            "requirementLibrary": REQUIREMENT_LIBRARY,
            "requirementSets": {name: list(keys) for name, keys in REQUIREMENT_SETS.items()},
            "cardDisplay": list(CARD_DISPLAY_FIELDS),
        }


@router.get("/cms/pages")
def cms_pages(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Every storefront page, with the sections inside it."""
    from core import ContentDocument

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        rows = db.scalars(select(ContentDocument)).all()
        pages = []
        for document in rows:
            summary = _page_summary(document)
            pages.append(summary)
        pages.sort(key=lambda p: (p["documentType"] != "marketplace_home", p["title"] or ""))
        return {"pages": pages}


@router.post("/cms/page")
def cms_page_create(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: PageCreate = Body(...)):
    """Create a new storefront page live with an empty section list."""
    from core import ContentDocument

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        doc_type = payload.document_type.strip()
        if not re.fullmatch(r"marketplace_[a-z]+", doc_type):
            raise HTTPException(422, "Page slug must be lowercase like marketplace_home or marketplace_deals")
        document_id = doc_type
        if db.get(ContentDocument, document_id):
            raise HTTPException(409, "A page with that type already exists")
        doc = ContentDocument(
            id=document_id,
            owner_type="platform",
            owner_id="platform",
            document_type=doc_type,
            title=payload.title.strip()[:200],
            status="published",
            data={"sections": []},
        )
        db.add(doc)
        db.commit()
        audit(db, "admin", staff.email, "cms.page.create", document_id, "live")
        return {"page": _page_summary(doc)}


@router.get("/cms/page")
def cms_page(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = ""):
    """One page, with its sections exactly as the storefront will read them."""
    from core import ContentDocument

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, id)
        if not document:
            raise HTTPException(404, "That page does not exist")
        summary = _page_summary(document)
        source = dict(document.data or {})
        sections = sorted(source.get("sections") or [], key=lambda section: section.get("position", 0))
        summary.update({
            "title": str(source.get("__title") or document.title),
            "data": source,
            "sections": sections,
            "sectionCount": len(sections),
            "visibleCount": sum(1 for section in sections if section.get("visible", True)),
        })
        return {"page": summary}


@router.get("/cms/page/section-preview")
def cms_page_section_preview(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                             id: str = Query(...), section_id: str = Query(...)):
    """Live Admin preview data for a section, including its real placements."""
    from core import SectionPlacement, decorate, public_product_fields, public_products, approved_products, categories, collections, brands, merchants, store_card, is_public_store
    from cms_sections import apply_placement_overrides, placement_is_live, section_is_live, selection_mode_of, source_of

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, id)
        if not document or document.owner_type != "platform":
            raise HTTPException(404, "That CMS page does not exist")
        source = dict(document.data or {})
        section = next((row for row in source.get("sections", [])
                        if isinstance(row, dict) and str(row.get("id") or "") == section_id), None)
        if not section:
            raise HTTPException(404, "That section does not exist on this page")

        products_by_id = {str(product.get("id")): product for product in all_products(db)}
        rows = db.scalars(select(SectionPlacement).where(
            SectionPlacement.document_id == id, SectionPlacement.section_id == section_id
        ).order_by(SectionPlacement.position, SectionPlacement.created_at)).all()
        published_sections = [row for row in ((document.data or {}).get("sections") or []) if isinstance(row, dict)]
        published_by_id = {str(row.get("id") or ""): row for row in published_sections}
        published_section = published_by_id.get(section_id)
        published_ids = set(published_by_id)
        current = now()
        preview_products = []
        for row in rows:
            product = products_by_id.get(str(row.product_id))
            if not product:
                continue
            shopper_product = decorate(db, [product])[0]
            safe = public_product_fields(shopper_product)
            safe["basePrice"] = shopper_product.get("price")
            safe["baseCompareAt"] = shopper_product.get("compareAt")
            safe = apply_placement_overrides(safe, row)
            is_public = (
                document.status == "published"
                and section_id in published_ids
                and section.get("visible", True) is not False
                and section_is_live(section, current)
                and placement_is_live(row, current)
                and marketplace_product_available(db, product)
            )
            if not getattr(row, "active", True):
                status = "Paused"
            elif not placement_is_live(row, current):
                status = "Scheduled or expired"
            elif not marketplace_product_available(db, product):
                status = "Not approved or unavailable"
            elif section_id not in published_ids or document.status != "published":
                status = "Not currently live"
            elif not section_is_live(section, current):
                status = "Section is scheduled or closed"
            else:
                status = "Live"
            safe["previewStatus"] = status
            safe["publicNow"] = is_public
            safe["placement"] = {
                "id": row.id,
                "active": bool(getattr(row, "active", True)),
                "startsAt": iso(row.starts_at) if row.starts_at else None,
                "endsAt": iso(row.ends_at) if row.ends_at else None,
                "quantity": row.quantity,
                "position": row.position,
            }
            preview_products.append(safe)
        return {
            "section": section,
            "products": preview_products,
            "assignedCount": len(preview_products),
            "publicNowCount": sum(1 for product in preview_products if product.get("publicNow")),
        }


@router.patch("/cms/page")
def cms_page_save(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: CmsPageIn = Body(...)):
    """Save a page immediately. Version rows are history, not a publish gate."""
    from core import ContentDocument, ContentVersion, SectionPlacement

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, payload.id)
        if not document:
            raise HTTPException(404, "That page does not exist")

        current_draft = _cms_draft(db, document.id)
        _assert_cms_revision(current_draft, payload.expectedVersion)
        data = dict((current_draft.data if current_draft is not None else document.data) or {})
        if payload.sections is not None:
            cleaned = []
            seen_ids = set()
            page_kind = "information" if str((document.data or {}).get("kind") or "").lower() == "information" else document.document_type
            known_types = set(SECTION_FIELDS) | {
                entry.get("type") for group in PALETTE for entry in group.get("entries", [])}
            for index, section in enumerate(payload.sections):
                if not isinstance(section, dict):
                    raise HTTPException(422, f"Section {index + 1} must be an object.")
                section_id = str(section.get("id") or "").strip()
                if not section_id:
                    raise HTTPException(422, f"Section {index + 1} needs a stable id.")
                if section_id in seen_ids:
                    raise HTTPException(422, f"Section id '{section_id}' is duplicated.")
                seen_ids.add(section_id)
                section_type = str(section.get("type") or "").strip()
                if section_type not in known_types:
                    raise HTTPException(422, f"'{section_type or '(empty)'}' is not a section type this storefront can render.")
                family = family_of(section_type)
                # Product detail is intentionally a template page, not a generic
                # landing page. Keep its pre-existing related-products rail as a
                # backward-compatible exception; new product sections must use
                # the four product-template blocks rendered by that route.
                legacy_related_products = (
                    page_kind == "marketplace_product"
                    and section_type == "product_carousel"
                    and str(section.get("source") or "").strip().lower() == "related"
                )
                # A section already on the page may always be re-saved, so no
                # operator is locked out of a page that predates this matrix.
                already_stored = any(
                    isinstance(row, dict) and str(row.get("id") or "") == section_id
                    for row in ((document.data or {}).get("sections") or [])
                )
                if (family and page_kind not in FAMILY_PAGE_KINDS.get(family, ())
                        and not legacy_related_products and not already_stored):
                    raise HTTPException(422, f"'{section_type}' cannot be used on a {page_kind} page.")
                try:
                    validate_section(section or {})
                except ValueError as error:
                    raise HTTPException(422, str(error))
                # The contract is written onto every saved section, so the
                # storefront and the product forms read one shape rather than
                # guessing what an operator meant.
                row = normalize_section(section or {})
                row["position"] = index + 1
                row.setdefault("visible", True)
                cleaned.append(row)
            data = _merge_cms_data(data, {"sections": canonicalize_sections(cleaned)})
        if payload.settings is not None:
            if document.document_type != "marketplace_explore":
                raise HTTPException(422, "This page does not have list settings")
            data = _merge_cms_data(data, {"settings": clean_explore_settings(payload.settings)})
        if payload.title is not None:
            data["__title"] = payload.title.strip()[:200]
        existing = db.scalars(
            select(ContentVersion.id).where(ContentVersion.document_id == document.id)
        ).all()
        document.data = data
        document.status = "published"
        if payload.sections is not None:
            active_section_ids = {
                str(section.get("id")) for section in data.get("sections", [])
                if isinstance(section, dict) and section.get("id") is not None
            }
            for placement in db.scalars(select(SectionPlacement).where(
                SectionPlacement.document_id == document.id
            )).all():
                if placement.section_id not in active_section_ids:
                    db.delete(placement)
        db.add(ContentVersion(id=new_id("ver"), document_id=document.id, version=len(existing) + 1,
                              status="published", data=data, note="Saved in the CMS",
                              created_by=staff.email))
        audit(db, "admin", staff.email, "cms.page.save", document.id, "live")
        db.commit()
        summary = _page_summary(document)
        summary.update({
            "sections": sorted(data.get("sections") or [], key=lambda section: section.get("position", 0)),
        })
        return {"page": summary}


@router.post("/auth/refresh")
def auth_refresh(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Silently rotate the operator session. Nothing is extended: the new token carries
    the original expiry, so the session still ends seven days after signing in."""
    from core import refresh_staff_session

    with SessionLocal() as db:
        result = refresh_staff_session(db, session, "admin")
        if not result:
            raise HTTPException(401, "That session has ended. Please sign in again.")
        return {"token": result["token"], "expiresAt": iso(result["expiresAt"]),
                "role": result["staff"].role, "permissions": result["staff"].permissions}

# ── Advertisements ─────────────────────────────────────────────────────────
# A record type of its own, because an advert is not a banner: it has a sponsor,
# a placement and a run of dates.


class AdvertIn(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    headline: Optional[str] = None
    body: Optional[str] = None
    mediaUrl: Optional[str] = None
    kind: Optional[str] = None
    #: Ordered creatives. One is a normal advert; several rotate in its band.
    media: Optional[list] = None
    href: Optional[str] = None
    placement: Optional[str] = None
    sponsor: Optional[str] = None
    position: Optional[int] = None
    active: Optional[bool] = None
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None


class AdvertRefIn(BaseModel):
    id: str


def _advert_running(advert: dict, stamp: str) -> bool:
    """Running means active and inside its own dates. ISO stamps compare as text."""
    if "active" in advert and not advert.get("active"):
        return False
    start = str(advert.get("startsAt") or "")
    end = str(advert.get("endsAt") or "")
    if start and start > stamp:
        return False
    if end and end < stamp:
        return False
    return True


@router.get("/cms/adverts")
def cms_adverts(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Every advertisement, and whether it is running right now."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        stamp = iso(now())
        rows = sorted(rows_of(db, "advert"), key=lambda row: row.get("position", 0))
        items = [{**row, "running": _advert_running(row, stamp)} for row in rows]
        return {
            "adverts": items,
            "counts": {
                "total": len(items),
                "running": sum(1 for item in items if item["running"]),
                "explore": sum(1 for item in items if item.get("placement") == "explore"),
            },
        }


@router.post("/cms/advert")
def cms_advert_save(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                    payload: AdvertIn = Body(...)):
    """Create or change an advertisement."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")

        advert_id = payload.id or new_id("adv")
        href = str(payload.href or "").strip()
        if href and (href.startswith(("//", "\\")) or any(ord(ch) < 32 for ch in href)
                     or (":" in href.split("/", 1)[0] and not __import__("re").match(r"^https://[^/\s]+(?:/|$)", href, __import__("re").I))):
            raise HTTPException(422, "Advertisement link must be a same-site path or HTTPS URL.")
        if href and not href.startswith("/") and not href.lower().startswith("https://"):
            raise HTTPException(422, "Advertisement link must be a same-site path or HTTPS URL.")
        existing = next((row for row in rows_of(db, "advert") if row.get("id") == advert_id), {})
        sent = {key: value for key, value in payload.model_dump().items() if value is not None}
        body = {**existing, **sent, "id": advert_id}
        body.setdefault("active", True)
        body.setdefault("placement", "explore")
        put_row(db, "advert", advert_id, body)
        audit(db, "admin", staff.email, "cms.advert.save", advert_id, staff.role)
        db.commit()
        return {"advert": body}


@router.delete("/cms/advert")
def cms_advert_remove(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                      payload: AdvertRefIn = Body(...)):
    """Take an advertisement out for good."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        existing = next((row for row in rows_of(db, "advert") if row.get("id") == payload.id), None)
        if not existing:
            raise HTTPException(404, "That advertisement does not exist")
        drop_row(db, "advert", payload.id)
        audit(db, "admin", staff.email, "cms.advert.delete", payload.id, staff.role)
        db.commit()
        return {"removed": payload.id}

# ── Placing a product in a section ─────────────────────────────────────────
# The form that uploads a product lists the sections it can go into, and each one
# asks its own questions. That is what these three calls store and return.


class PlacementIn(BaseModel):
    productId: Optional[str] = None
    slug: Optional[str] = None
    documentId: str
    sectionId: str
    sectionType: Optional[str] = None
    price: Optional[float] = None
    compareAt: Optional[float] = None
    quantity: Optional[int] = None
    position: Optional[int] = None
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None
    config: Optional[dict] = None
    active: Optional[bool] = None


class PlacementRefIn(BaseModel):
    id: str


class PlacementSetIn(BaseModel):
    productId: Optional[str] = None
    slug: Optional[str] = None
    sections: list[dict] = []


def _placement_json(row) -> dict:
    return {
        "id": row.id, "productId": row.product_id, "slug": row.product_slug,
        "documentId": row.document_id, "sectionId": row.section_id,
        "sectionType": row.section_type, "price": row.price, "compareAt": row.compare_at,
        "quantity": row.quantity, "position": row.position,
        "startsAt": iso(row.starts_at) if row.starts_at else None,
        "endsAt": iso(row.ends_at) if row.ends_at else None,
        "config": row.config or {}, "active": bool(getattr(row, "active", True)),
    }


def _validate_placement_values(product: dict, section: dict, item: dict) -> dict:
    """Validate one placement payload for both single and bulk writes."""
    for key in ("price", "compareAt"):
        if item.get(key) is not None and not 0 <= float(item[key]) <= 1_000_000_000:
            raise HTTPException(422, f"Placement {key} must be between 0 and 1,000,000,000.")
    if item.get("quantity") is not None and int(item["quantity"]) < 0:
        raise HTTPException(422, "Placement quantity cannot be negative.")
    if item.get("quantity") is not None and int(product.get("stock") or 0) > 0 and int(item["quantity"]) > int(product["stock"]):
        raise HTTPException(422, "Placement quantity cannot exceed product stock.")
    if item.get("position") is not None and int(item["position"]) < 1:
        raise HTTPException(422, "Placement position must be at least 1.")
    starts, ends = item.get("startsAt"), item.get("endsAt")
    if starts and ends and parse(ends, None) <= parse(starts, None):
        raise HTTPException(422, "A placement cannot end before it starts.")
    schema = {str(field.get("key")): field for field in product_config_schema(section) if isinstance(field, dict)}
    config = item.get("config")
    if config is not None:
        if not isinstance(config, dict):
            raise HTTPException(422, "Placement config must be an object.")
        for key, value in config.items():
            field = schema.get(str(key))
            if field and field.get("kind") == "color" and value not in (None, "") and not is_safe_css_color(value, allow_gradient=bool(field.get("allowGradient"))):
                raise HTTPException(422, f"Choose a valid colour for {field.get('label') or key}.")
    return item


@router.get("/product/sections")
def product_sections(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                     slug: str = Query("")):
    """Where one product sits, and every section it could sit in.

    The second half is what the upload form needs: every section in the CMS that
    can hold a product, with the section it belongs to and what it already has.
    """
    from core import ContentDocument, SectionPlacement

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")

        # The new-product form has no slug yet and needs exactly the same list the edit
        # form shows: only the "already placed here" half needs a product to look up.
        placements = [] if not slug.strip() else [_placement_json(row) for row in db.scalars(
            select(SectionPlacement).where(SectionPlacement.product_slug == slug)).all()]

        available = []
        for document in db.scalars(select(ContentDocument)).all():
            source_data = dict(document.data or {})
            for section in source_data.get("sections", []):
                if not is_assignable_product_section(document, section):
                    continue
                used = [p for p in placements if p["sectionId"] == section.get("id")]
                available.append({
                    "documentId": document.id,
                    "documentTitle": document.title,
                    "sectionId": section.get("id"),
                    "sectionName": section.get("name") or section.get("type"),
                    "sectionType": section.get("type"),
                    "source": str(section.get("source") or "assigned").strip().lower(),
                    # Everything in this list is filled by hand. The presentation
                    # and its schema say which extra fields the section asks for.
                    "selectionMode": "manual",
                    "presentation": presentation_of(section),
                    "productConfigSchema": product_config_schema(section),
                    "startsAt": section.get("startsAt"),
                    "endsAt": section.get("endsAt"),
                    "status": "published" if document.status == "published" else "unavailable",
                    "placements": len(used),
                })
        return {"placements": placements, "available": available}


@router.post("/product/section")
def product_section_save(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                         payload: PlacementIn = Body(...)):
    """Put a product into a section, on that section's terms."""
    from core import ContentDocument, SectionPlacement
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        document = db.get(ContentDocument, payload.documentId)
        if not document or document.owner_type != "platform":
            raise HTTPException(404, "That CMS page does not exist")
        source_data = dict(document.data or {})
        section = next((item for item in source_data.get("sections", []) if item.get("id") == payload.sectionId), None)
        if not section or not is_assignable_product_section(document, section):
            raise HTTPException(400, "Products can only be assigned to CMS product sections")
        product = next((p for p in all_products(db)
                        if p.get("id") == payload.productId or p.get("slug") == payload.slug), None)
        if not product:
            raise HTTPException(404, "That product does not exist")
        _validate_placement_values(product, section, payload.model_dump())

        existing = db.scalar(select(SectionPlacement).where(
            SectionPlacement.product_id == product["id"],
            SectionPlacement.document_id == payload.documentId,
            SectionPlacement.section_id == payload.sectionId,
        ))
        row = existing or SectionPlacement(
            id=new_id("plc"), product_id=product["id"], product_slug=product["slug"],
            document_id=payload.documentId, section_id=payload.sectionId,
        )
        row.section_type = payload.sectionType or row.section_type or ""
        if payload.price is not None and (float(payload.price) < 0 or float(payload.price) > 1_000_000_000):
            raise HTTPException(422, "Placement price must be between 0 and 1,000,000,000.")
        if payload.compareAt is not None and (float(payload.compareAt) < 0 or float(payload.compareAt) > 1_000_000_000):
            raise HTTPException(422, "Compare-at price must be between 0 and 1,000,000,000.")
        if payload.quantity is not None and payload.quantity < 0:
            raise HTTPException(422, "Placement quantity cannot be negative.")
        if payload.quantity is not None and int(product.get("stock") or 0) > 0 and payload.quantity > int(product["stock"]):
            raise HTTPException(422, "Placement quantity cannot exceed product stock.")
        if payload.startsAt and payload.endsAt and parse(payload.endsAt, None) <= parse(payload.startsAt, None):
            raise HTTPException(422, "A placement cannot end before it starts.")
        fields = payload.model_fields_set
        # A placement with no price of its own inherits the product's price, so a
        # section only holds a different price when someone deliberately set one.
        row.price = float(payload.price if payload.price is not None else product.get("price") or 0.0)
        if "compareAt" in fields:
            row.compare_at = float(payload.compareAt or 0)
        elif existing is None:
            row.compare_at = float(product.get("compareAt") or 0.0)
        row.quantity = int(payload.quantity if payload.quantity is not None else product.get("stock") or 0)
        row.position = int(payload.position or row.position or 1)
        if "startsAt" in fields:
            row.starts_at = parse(payload.startsAt, None)
        if "endsAt" in fields:
            row.ends_at = parse(payload.endsAt, None)
        if "config" in fields:
            row.config = payload.config or {}
        if payload.active is not None:
            row.active = payload.active
        if existing is None:
            db.add(row)
        audit(db, "admin", staff.email, "product.section", product["slug"],
              f"{payload.documentId}/{payload.sectionId}")
        db.commit()
        return {"placement": _placement_json(row)}


@router.delete("/product/section")
def product_section_remove(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                           payload: PlacementRefIn = Body(...)):
    """Take a product out of a section. The product itself is untouched."""
    from core import SectionPlacement

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        row = db.get(SectionPlacement, payload.id)
        if not row:
            raise HTTPException(404, "That placement does not exist")
        slug = row.product_slug
        db.delete(row)
        audit(db, "admin", staff.email, "product.section.remove", slug, payload.id)
        db.commit()
        return {"removed": payload.id}


@router.put("/product/sections")
def product_sections_replace(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                             payload: PlacementSetIn = Body(...)):
    """Replace all placements for a platform product in one transaction."""
    from core import SectionPlacement
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "catalog.manage")
        product = find_product(db, payload.productId or payload.slug or "")
        if not product or not is_platform_product(product):
            raise HTTPException(404, "That platform product does not exist")
        requested = []
        seen: set[tuple[str, str]] = set()
        for item in payload.sections:
            document_id, section_id = str(item.get("documentId") or ""), str(item.get("sectionId") or "")
            key = (document_id, section_id)
            if not document_id or not section_id or key in seen:
                continue
            document = db.get(ContentDocument, document_id)
            if not document or document.owner_type != "platform":
                raise HTTPException(400, "Choose only platform CMS sections")
            source = dict(document.data or {})
            section = next((value for value in source.get("sections", [])
                            if value.get("id") == section_id
                            and is_assignable_product_section(document, value)), None)
            if not section:
                raise HTTPException(400, "Choose only active product sections")
            _validate_placement_values(product, section, item)
            for field_name, label, integer in (("price", "Placement price", False), ("compareAt", "Compare-at price", False), ("quantity", "Placement quantity", True), ("position", "Placement position", True)):
                if field_name not in item or item.get(field_name) is None:
                    continue
                try:
                    number = float(item[field_name])
                except (TypeError, ValueError):
                    raise HTTPException(422, f"{label} must be finite and non-negative")
                if not math.isfinite(number) or number < 0 or (integer and not number.is_integer()):
                    raise HTTPException(422, f"{label} must be finite and non-negative")
            starts = parse(item.get("startsAt"), None) if "startsAt" in item and item.get("startsAt") else None
            ends = parse(item.get("endsAt"), None) if "endsAt" in item and item.get("endsAt") else None
            if "startsAt" in item and item.get("startsAt") and starts is None or "endsAt" in item and item.get("endsAt") and ends is None:
                raise HTTPException(422, "Placement dates must be valid ISO timestamps")
            if starts and ends and ends <= starts:
                raise HTTPException(422, "A placement cannot end before it starts")
            if item.get("quantity") is not None and int(item["quantity"]) > int(product.get("stock") or 0):
                raise HTTPException(422, "Placement quantity cannot exceed product stock")
            seen.add(key)
            requested.append((document_id, section_id, section, item))
        old_rows = {(row.document_id, row.section_id): row for row in db.scalars(select(SectionPlacement).where(SectionPlacement.product_id == product["id"])).all()}
        for row in old_rows.values():
            db.delete(row)
        for document_id, section_id, section, item in requested:
            old = old_rows.get((document_id, section_id))
            raw_config = item.get("config") if isinstance(item.get("config"), dict) else {}
            config_schema = {
                str(field.get("key")): field
                for field in product_config_schema(section)
                if isinstance(field, dict) and field.get("key")
            }
            placement_config: dict = {}
            for key, value in raw_config.items():
                field = config_schema.get(str(key))
                if not field:
                    continue
                if field.get("kind") == "color" and value not in (None, ""):
                    if not is_safe_css_color(value, allow_gradient=bool(field.get("allowGradient"))):
                        raise HTTPException(422, f"Choose a valid colour for {field.get('label') or key}.")
                placement_config[str(key)] = value
            db.add(SectionPlacement(
                id=new_id("plc"), product_id=product["id"], product_slug=product["slug"],
                document_id=document_id, section_id=section_id, section_type=section.get("type", ""),
                price=float(item.get("price") if item.get("price") is not None else product.get("price") or 0),
                compare_at=float(item.get("compareAt") if item.get("compareAt") is not None else product.get("compareAt") or 0),
                quantity=int(item.get("quantity") if item.get("quantity") is not None else product.get("stock") or 0),
                position=int(item.get("position") or 1),
                # A placement carries its own window and its own campaign fields.
                # That is what lets one product sit in a Flash Sale on different
                # terms from the same product in a plain row.
                starts_at=parse(item["startsAt"], None) if "startsAt" in item else (old.starts_at if old else None),
                ends_at=parse(item["endsAt"], None) if "endsAt" in item else (old.ends_at if old else None),
                config=placement_config if "config" in item else (old.config if old else {}),
                active=bool(item.get("active")) if "active" in item else (old.active if old else True),
            ))
        audit(db, "admin", staff.email, "product.sections.replace", product["slug"], str(len(requested)))
        db.commit()
        return {"productId": product["id"], "slug": product["slug"], "count": len(requested)}

# ── Removing a seller account ──────────────────────────────────────────────
# Owner only, and refused while the seller has orders. An order is a record of what
# somebody bought and paid for; deleting the seller it belonged to would leave that
# record attached to nobody. Suspending stops them trading and signing in, and keeps
# the history - which is what most "delete this seller" requests actually want.


class MerchantRefIn(BaseModel):
    id: str


@router.delete("/merchant")
def delete_merchant(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                    payload: MerchantRefIn = Body(...)):
    """Take a seller account out: their sign-ins, their products, the store itself."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "merchant.approve")

        # An administrator runs the platform; only an owner removes an account from it.
        if "*" not in (staff.permissions or []):
            raise HTTPException(403, "Only an owner can delete a seller account")

        found = find_merchant(db, payload.id)
        if not found:
            raise HTTPException(404, "That seller does not exist")
        merchant_id = found["id"]

        placed = [row for row in db.scalars(select(Order)).all()
                  if any((item or {}).get("merchantId") == merchant_id
                         for item in (row.data or {}).get("items", []))]
        if placed:
            raise HTTPException(
                409,
                f"That seller has {len(placed)} order(s). Suspend the account instead — "
                f"deleting it would leave those orders attached to nobody.",
            )

        products = [product for product in all_products(db)
                    if product.get("merchantId") == merchant_id]
        for product in products:
            drop_row(db, "product", product["slug"])

        sign_ins = db.scalars(select(StaffUser).where(
            StaffUser.subject_type == "merchant", StaffUser.subject_id == merchant_id)).all()
        for row in sign_ins:
            for session_row in db.scalars(select(StaffSession).where(StaffSession.staff_id == row.id)).all():
                db.delete(session_row)
            db.delete(row)

        drop_row(db, "merchant", found["slug"])
        audit(db, "admin", staff.email, "merchant.delete", found["slug"], staff.role)
        db.commit()
        return {"removed": merchant_id, "name": found.get("name"),
                "products": len(products), "signIns": len(sign_ins)}

# ── Acting on an order ─────────────────────────────────────────────────────
# Cancelling, refunding and resending a confirmation. Each one is refused when it would
# be wrong - cancelling an order already on its way, refunding one that was never paid -
# and each leaves a line in the order's own timeline, so what was done and when is part
# of the order rather than something someone has to remember.


class OrderRefIn(BaseModel):
    id: str
    reason: Optional[str] = None


@router.post("/order/{action}")
def order_action(action: str, session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                 payload: OrderRefIn = Body(...)):
    """Cancel, refund or resend. One endpoint, because they share their guards."""
    from notifications import order_confirmation

    if action not in ("cancel", "refund", "resend"):
        raise HTTPException(400, "That is not something that can be done to an order")

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "orders.manage")

        order = db.get(Order, payload.id)
        if not order:
            raise HTTPException(404, "That order does not exist")

        data = dict(order.data or {})
        if str(data.get("channel") or "").lower() != "marketplace":
            raise HTTPException(404, "That order is not a Ferixas marketplace order")
        timeline = list(data.get("timeline") or [])
        paid = str(data.get("payment") or "").lower() in PAID_PAYMENT_STATES
        done = str(data.get("fulfillment") or "").lower() in ("delivered", "completed")
        cancelled = str(data.get("fulfillment") or "").lower() == "cancelled"

        if action == "cancel":
            if cancelled:
                raise HTTPException(409, "That order was already cancelled")
            if done:
                raise HTTPException(409, "That order has already been delivered, so it cannot be cancelled. Refund it instead.")
            if paid:
                raise HTTPException(409, "Paid-order cancellation is unavailable until a verified refund flow is connected. No order or payment state was changed.")
            data["fulfillment"] = "cancelled"
            timeline.append({"label": "Cancelled", "at": iso(now()), "by": staff.email,
                             **({"note": payload.reason} if payload.reason else {})})
            message = "Unpaid order cancelled. No payment was processed."

        elif action == "refund":
            if not paid:
                raise HTTPException(409, "That order was never paid, so there is nothing to refund.")
            raise HTTPException(409, "Refunds are unavailable until a verified payment-provider refund flow is connected. No payment state was changed.")

        else:
            if not paid:
                raise HTTPException(409, "An order confirmation can only be resent after marketplace payment is confirmed.")
            to = str(data.get("contactEmail") or "")
            if not to:
                buyer = db.get(User, order.user_id)
                to = buyer.email if buyer else ""
            if not to:
                raise HTTPException(409, "That order has no email address to send to.")
            try:
                order_confirmation(to=to, name=to.split("@")[0],
                                   number=str(data.get("number") or order.id),
                                   total=float(data.get("total") or 0))
            except Exception as error:
                raise HTTPException(502, f"The confirmation could not be sent: {error}")
            timeline.append({"label": "Confirmation resent", "at": iso(now()), "by": staff.email})
            message = f"Confirmation sent to {to}."

        data["timeline"] = timeline
        order.data = data
        audit(db, "admin", staff.email, f"order.{action}", order.id, staff.role)
        db.commit()
        return {"order": {"id": order.id, "payment": data.get("payment"),
                          "fulfillment": data.get("fulfillment"), "timeline": timeline},
                "message": message}


@router.patch("/cms/page/content")
def cms_page_content_patch(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Save the content fields of an information page.

    Information pages carry editable text - headings, intros, lists of
    clauses, cards and links - under data.content. Managed pages carry
    sections instead and are edited by PATCH /cms/page. This endpoint only
    writes data.content, so it can never touch a page's sections.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        page_id = str(payload.get("id") or "").strip()
        content = payload.get("content")
        if not page_id:
            raise HTTPException(400, "Which page?")
        if not isinstance(content, dict):
            raise HTTPException(400, "content must be an object")
        doc = db.get(ContentDocument, page_id)
        if not doc or doc.owner_type != "platform":
            raise HTTPException(404, "That page does not exist")
        data = dict(doc.data or {})
        data["content"] = content
        doc.data = data
        doc.status = "published"
        latest = db.scalar(select(ContentVersion.version).where(
            ContentVersion.document_id == doc.id).order_by(ContentVersion.version.desc()))
        version = int(latest or 0) + 1
        db.add(ContentVersion(id=new_id("ver"), document_id=doc.id, version=version,
                              status="published", data=data, note="Information page content saved",
                              created_by=staff.email))
        audit(db, "admin", staff.email, "cms.page.content", page_id, "content fields")
        db.commit()
        return {"ok": True, "id": page_id, "content": content, "savedTo": "live", "version": version}


@router.post("/seed")
def seed_platform_content(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Create the platform's starter pages and homepage composition.

    An explicit action rather than a side effect of reading: a GET must never
    write, and an operator should be able to see what was created. Idempotent,
    so it is safe to run again.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        result = seed_platform_pages(db)
        audit(db, "staff", str(getattr(staff, "id", "")), "platform.seed", "platform",
              f"created={result['created']} existing={result['existing']}")
        db.commit()
        return result


@router.post("/seed/demo")
def seed_demo_content(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Fill an empty installation with the demonstration catalogue.

    Separate from the page seed because it writes products, departments, brands
    and a platform store: an operator should be able to add the starter pages to
    a live shop without also adding sample goods to it. Idempotent, and safe to
    run on a database that already holds content.
    """
    from seed_demo import seed_demo_catalogue
    from seed_stores import seed_stores

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        result = seed_demo_catalogue(db)
        result["stores"] = seed_stores(db)
        audit(db, "staff", str(getattr(staff, "id", "")), "platform.seed.demo", "platform",
              f"created={result}")
        db.commit()
        return result


# ── Support: block, password reset, view-as-user ───────────────────────────
#
# Everything here changes another person's access, so each one is permission
# checked, refused for the wrong role, and written to the audit log with the
# operator's email. None of it may be reached by a customer token.


class BlockIn(BaseModel):
    id: str
    blocked: bool
    reason: Optional[str] = None


@router.post("/users/block")
def user_block(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: BlockIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.manage")
        found = db.get(User, payload.id)
        if not found:
            raise HTTPException(404, "Customer not found")
        found.is_blocked = bool(payload.blocked)
        found.blocked_reason = (payload.reason or "").strip()[:300] if payload.blocked else ""
        if payload.blocked:
            # Drop every live session, so a blocked account is out at once even
            # on a device that is already signed in.
            for row in db.scalars(select(SessionToken).where(SessionToken.user_id == found.id)).all():
                db.delete(row)
        audit(db, "admin", staff.email, "user.block" if payload.blocked else "user.unblock",
              found.email, found.blocked_reason or "")
        db.commit()
        return {"user": _user_row(db, found)}


class PlanIn(BaseModel):
    id: str
    plan: str


@router.post("/users/plan")
def user_plan(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: PlanIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.manage")
        plan = (payload.plan or "").strip().lower()
        if plan not in PLANS:
            raise HTTPException(400, f"Choose a plan from: {', '.join(sorted(PLANS))}")
        found = db.get(User, payload.id)
        if not found:
            raise HTTPException(404, "Customer not found")
        found.plan = plan
        audit(db, "admin", staff.email, "user.plan", found.email, plan)
        db.commit()
        return {"user": _user_row(db, found)}


@router.post("/users/password-reset")
def user_password_reset(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Send a one-time reset link. The link is never returned to the console."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.manage")
        found = db.get(User, str(payload.get("id")))
        if not found:
            raise HTTPException(404, "Customer not found")
        raw = secrets.token_urlsafe(32)
        db.add(PasswordReset(id=new_id("rst"), user_id=found.id,
                             token_hash=hashlib.sha256(raw.encode()).hexdigest(),
                             expires_at=now() + timedelta(hours=2),
                             requested_by=staff.email))
        audit(db, "admin", staff.email, "user.password_reset", found.email, "reset link sent")
        db.commit()

    base = (os.getenv("PUBLIC_APP_URL") or "").rstrip("/")
    link = f"{base}/reset-password?token={raw}" if base else f"/reset-password?token={raw}"
    from notifications import send_email
    delivered = send_email(
        to=found.email, subject="Reset your Ferixas password",
        html=(f"<h1>Reset your password</h1><p>An operator at Ferixas sent you a password reset link. "
              f"It works once and expires in two hours.</p><p><a href=\"{link}\">Choose a new password</a></p>"
              f"<p>If you did not expect this, you can ignore it and your password stays as it is.</p>"),
    )
    return {"sent": True, "delivered": bool(delivered), "email": found.email,
            # Without an email provider the link cannot reach the customer, so it
            # is reported back for the operator to pass on. It is never stored.
            "link": None if delivered else link}


@router.post("/impersonate")
def impersonate_start(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Open a read-only session as a customer, for support and debugging."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.manage")
        found = db.get(User, str(payload.get("id")))
        if not found:
            raise HTTPException(404, "Customer not found")
        if getattr(found, "is_blocked", False):
            raise HTTPException(409, "This account is blocked. Unblock it before viewing it.")
        token = secrets.token_urlsafe(32)
        db.add(Impersonation(id=new_id("imp"), staff_id=staff.id, staff_email=staff.email,
                             user_id=found.id, token=token,
                             expires_at=now() + timedelta(minutes=30)))
        audit(db, "admin", staff.email, "user.impersonate", found.email, "read-only session opened")
        db.commit()
        return {"token": token, "user": public_user(found), "readOnly": True, "expiresInMinutes": 30}


@router.post("/impersonate/end")
def impersonate_end(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        row = db.scalar(select(Impersonation).where(Impersonation.token == str(payload.get("token") or "")))
        if not row:
            return {"ended": False}
        if row.staff_id != staff.id:
            raise HTTPException(403, "That session belongs to another operator")
        row.ended_at = now()
        audit(db, "admin", staff.email, "user.impersonate.end", row.user_id, "read-only session closed")
        db.commit()
        return {"ended": True}


@router.get("/impersonations")
def impersonation_list(session: Optional[str] = Header(None, alias="X-Ferix-Session"), limit: int = 50):
    """Who looked at whom, and when. This is the record that makes view-as safe."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "customer.manage")
        rows = db.scalars(select(Impersonation).order_by(Impersonation.created_at.desc())
                          .limit(max(1, min(200, limit)))).all()
        out = []
        for row in rows:
            user = db.get(User, row.user_id)
            out.append({"id": row.id, "operator": row.staff_email,
                        "userEmail": user.email if user else row.user_id,
                        "startedAt": iso(row.created_at), "endedAt": iso(row.ended_at) if row.ended_at else None,
                        "active": row.ended_at is None and aware(row.expires_at) > now()})
        return {"sessions": out}


# ── Error log ──────────────────────────────────────────────────────────────

@router.get("/errors")
def error_log(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
              search: Optional[str] = None, limit: int = 100):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "errors.view")
        rows = db.scalars(select(ErrorLog).order_by(ErrorLog.created_at.desc())
                          .limit(max(1, min(500, limit)))).all()
        events = [{"id": r.id, "route": r.route, "method": r.method, "status": r.status,
                   "message": r.message, "actorType": r.actor_type, "actorEmail": r.actor_email,
                   "path": r.request_path, "at": iso(r.created_at)} for r in rows]
        if search:
            q = search.strip().lower()
            events = [e for e in events
                      if q in (e["message"] or "").lower() or q in (e["actorEmail"] or "").lower()
                      or q in (e["route"] or "").lower()]
        return {"errors": events, "total": len(events)}


@router.get("/error")
def error_detail(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "errors.view")
        row = db.get(ErrorLog, id)
        if not row:
            raise HTTPException(404, "Error not found")
        return {"error": {"id": row.id, "route": row.route, "method": row.method, "status": row.status,
                          "message": row.message, "trace": row.trace, "actorType": row.actor_type,
                          "actorEmail": row.actor_email, "path": row.request_path,
                          "at": iso(row.created_at)}}


# ── Feature toggles ────────────────────────────────────────────────────────

@router.get("/toggles")
def toggles_list(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "toggles.manage")
        return {"toggles": all_toggles(db)}


@router.post("/toggles")
def toggle_set(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "toggles.manage")
        key = str(payload.get("key") or "").strip()
        known = {spec["key"] for spec in FEATURE_TOGGLES}
        if key not in known:
            raise HTTPException(400, "That switch does not exist")
        enabled = bool(payload.get("enabled"))
        row = db.get(FeatureToggle, key)
        spec = next(s for s in FEATURE_TOGGLES if s["key"] == key)
        if row is None:
            row = FeatureToggle(key=key, label=spec["label"], description=spec["description"])
            db.add(row)
        row.enabled = enabled
        row.updated_at = now()
        row.updated_by = staff.email
        audit(db, "admin", staff.email, "toggle.set", key, "on" if enabled else "off")
        db.commit()
        return {"toggles": all_toggles(db)}


# ── Refunds ────────────────────────────────────────────────────────────────

@router.get("/refunds")
def refund_list(session: Optional[str] = Header(None, alias="X-Ferix-Session"), limit: int = 100):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "payments.view")
        rows = db.scalars(select(Refund).order_by(Refund.created_at.desc())
                          .limit(max(1, min(500, limit)))).all()
        return {"refunds": [{"id": r.id, "orderId": r.order_id, "userId": r.user_id, "amount": r.amount,
                             "reason": r.reason, "status": r.status, "issuedBy": r.issued_by,
                             "at": iso(r.created_at)} for r in rows],
                "total": round(sum(r.amount for r in rows), 2)}


@router.post("/refunds")
def refund_create(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    """Refund a paid order.

    This records the refund and marks the order refunded. It does NOT move money:
    no payment provider is connected, so the provider reference stays empty and
    the status says so rather than claiming a transfer happened.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "payments.manage")
        order_id = str(payload.get("orderId") or "").strip()
        row = db.get(Order, order_id)
        if not row:
            # Orders are also addressable by their display number.
            row = next((o for o in db.scalars(select(Order)).all()
                        if str((o.data or {}).get("number") or "") == order_id), None)
        if not row:
            raise HTTPException(404, "Order not found")
        data = dict(row.data or {})
        if str(data.get("payment") or "").lower() not in PAID_PAYMENT_STATES:
            raise HTTPException(409, "Only a paid order can be refunded")
        already = round(sum(r.amount for r in db.scalars(select(Refund)
                          .where(Refund.order_id == row.id)).all()), 2)
        total = float(data.get("total") or 0)
        try:
            amount = float(payload.get("amount") if payload.get("amount") is not None else total)
        except (TypeError, ValueError):
            raise HTTPException(400, "Enter a refund amount")
        if amount <= 0:
            raise HTTPException(400, "Enter a refund amount greater than zero")
        if round(already + amount, 2) > round(total, 2) + 0.01:
            raise HTTPException(409, f"That is more than the order total. {total - already:,.2f} is left to refund.")
        reason = str(payload.get("reason") or "").strip()[:400]
        db.add(Refund(id=new_id("rfd"), order_id=row.id, user_id=row.user_id, amount=round(amount, 2),
                       reason=reason, status="recorded", issued_by=staff.email))
        if round(already + amount, 2) >= round(total, 2) - 0.01:
            data["payment"] = "refunded"
            data["fulfillment"] = "cancelled"
        data["refunded"] = round(already + amount, 2)
        row.data = data
        audit(db, "admin", staff.email, "order.refund", str(data.get("number") or row.id),
              f"{amount:,.2f} {reason}".strip())
        db.commit()
        return {"refund": {"orderId": row.id, "amount": round(amount, 2), "reason": reason,
                           "status": "recorded", "refundedTotal": data["refunded"]},
                "order": _order_row(db, row),
                # Stated plainly so nobody reads a recorded refund as money moved.
                "note": "Recorded. No payment provider is connected, so no money has moved yet."}


# ── What is in a section, and putting something else in it ──────────────────
#
# A section used to be words only: the products came from a rule or from a table
# elsewhere, and nothing in the console could say "this band holds these five
# products at these prices". That is what these two routes are for. They are the
# only way a placement is written, so the section the shopper sees and the list
# the operator edits cannot disagree.


@router.get("/cms/section-products")
def cms_section_products(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                         id: str = Query(...), section_id: str = Query(...)):
    """The products in one section, exactly as the storefront resolves them."""
    from core import ContentDocument, SectionPlacement, decorate, marketplace_product_available, product_rows, public_products
    from sqlalchemy import select as _select

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, id)
        if document is None:
            raise HTTPException(404, "That page does not exist")
        section = next((s for s in ((document.data or {}).get("sections") or [])
                        if str(s.get("id")) == section_id), None)
        if section is None:
            raise HTTPException(404, "That section does not exist")

        catalogue = public_products(db, decorate(db, [p for p in product_rows(db)
                                                      if marketplace_product_available(db, p)]))
        by_id = {str(p["id"]): p for p in catalogue}
        rows = db.scalars(_select(SectionPlacement).where(
            SectionPlacement.document_id == id,
            SectionPlacement.section_id == section_id,
        )).all()
        placed = sorted(rows, key=lambda r: (r.position or 0, r.created_at))
        items = []
        for row in placed:
            product = by_id.get(str(row.product_id)) or {}
            items.append({
                "productId": row.product_id,
                "title": product.get("title") or row.product_slug,
                "slug": product.get("slug") or row.product_slug,
                "image": (product.get("images") or [None])[0],
                "listPrice": product.get("price") or 0,
                "price": row.price or 0,
                "compareAt": row.compare_at or 0,
                "quantity": row.quantity or 0,
                "position": row.position or 0,
                "active": bool(row.active),
                "label": (row.config or {}).get("label") or "",
            })
        return {
            "section": {"id": section_id, "title": section.get("title"),
                        "source": section.get("source") or "assigned",
                        "presentation": section.get("presentation") or "standard"},
            "items": items,
            "assigned": bool(items),
        }


class SectionProductsIn(BaseModel):
    id: str
    sectionId: str
    items: list[dict] = []


@router.put("/cms/section-products")
def cms_save_section_products(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                              payload: SectionProductsIn = Body(...)):
    """Replace the contents of a curated section.

    The whole list is sent, so the result is exactly what the operator sees - no
    merging, no half-applied reorder. A price on an item is honoured by the card,
    which is how one band can run a different price from the same product's own.
    """
    from core import ContentDocument, SectionPlacement, product_rows
    from sqlalchemy import select as _select
    import uuid as _uuid

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        document = db.get(ContentDocument, payload.id)
        if document is None:
            raise HTTPException(404, "That page does not exist")
        known = {str(p.get("id")): p for p in product_rows(db)}
        for row in db.scalars(_select(SectionPlacement).where(
            SectionPlacement.document_id == payload.id,
            SectionPlacement.section_id == payload.sectionId,
        )).all():
            db.delete(row)
        written = 0
        for index, item in enumerate(payload.items, start=1):
            product_id = str(item.get("productId") or "").strip()
            if not product_id:
                continue
            product = known.get(product_id)
            if product is None:
                raise HTTPException(400, f"Unknown product: {product_id}")
            db.add(SectionPlacement(
                id="plc_" + _uuid.uuid4().hex[:12],
                product_id=product_id,
                product_slug=str(product.get("slug") or ""),
                document_id=payload.id,
                section_id=payload.sectionId,
                section_type="product_carousel",
                price=float(item.get("price") or 0),
                compare_at=float(item.get("compareAt") or 0),
                quantity=int(item.get("quantity") or 0),
                position=index,
                config={"label": str(item.get("label") or "")},
                active=bool(item.get("active", True)),
            ))
            written += 1
        db.commit()
        return {"ok": True, "count": written}


# ── Where a product appears, seen from the product ──────────────────────────
#
# The same rows the section panel writes, read the other way round: for one
# product, every section on every page that can hold it, whether it is in that
# section, and at what price. One storage model, two views - so the product form
# and the section editor can never disagree about what the shopper will see.


def _assignable_sections(db, product_id: str = "") -> list[dict]:
    """Product sections a product can be placed in, page by page."""
    from core import ContentDocument, SectionPlacement
    from sqlalchemy import select as _select

    documents = db.scalars(_select(ContentDocument).where(
        ContentDocument.owner_type == "platform",
        ContentDocument.status == "published",
    )).all()
    placed: dict[tuple[str, str], SectionPlacement] = {}
    if product_id:
        for row in db.scalars(_select(SectionPlacement).where(
            SectionPlacement.product_id == product_id)).all():
            placed[(row.document_id, row.section_id)] = row

    pages = []
    for document in sorted(documents, key=lambda d: d.document_type):
        rows = []
        for section in sorted((document.data or {}).get("sections") or [],
                              key=lambda s: s.get("position", 0)):
            if section.get("type") not in ("product_carousel", "product_grid"):
                continue
            # The paginated catalogue is the whole feed, not a slot to place into.
            if section.get("type") == "product_grid" and section.get("perPage") is not None:
                continue
            seat = placed.get((document.id, str(section.get("id"))))
            rows.append({
                "sectionId": str(section.get("id")),
                "title": section.get("title") or section.get("type"),
                "presentation": section.get("presentation") or "standard",
                "inSection": seat is not None,
                "price": float(seat.price) if seat else 0,
                "compareAt": float(seat.compare_at) if seat else 0,
                "label": ((seat.config or {}).get("label") if seat else "") or "",
            })
        if not rows:
            continue
        pages.append({
            "documentId": document.id,
            "page": str((document.data or {}).get("__title") or document.title),
            "path": PAGE_PATHS.get(document.document_type, ""),
            "sections": rows,
        })
    return pages


@router.get("/cms/product-destinations")
def cms_product_destinations(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                             product_id: str = Query("")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        return {"pages": _assignable_sections(db, product_id)}


class DestinationsIn(BaseModel):
    productId: str
    items: list[dict] = []


@router.put("/cms/product-destinations")
def cms_save_product_destinations(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                                  payload: DestinationsIn = Body(...)):
    """Set every section this product sits in, in one save.

    The list is the whole answer: a section missing from it is a section the
    product has been taken out of. That is what makes "both pages at once" and
    "just the homepage" the same gesture, and it cannot leave a stale seat behind.
    """
    from core import ContentDocument, SectionPlacement, product_rows
    from sqlalchemy import select as _select
    import uuid as _uuid

    with SessionLocal() as db:
        staff = require_staff(db, session, "admin")
        require_permission(staff, "cms.manage")
        product = next((p for p in product_rows(db) if str(p.get("id")) == payload.productId), None)
        if product is None:
            raise HTTPException(400, "Unknown product")
        for row in db.scalars(_select(SectionPlacement).where(
            SectionPlacement.product_id == payload.productId)).all():
            db.delete(row)
        written = 0
        for item in payload.items:
            document_id = str(item.get("documentId") or "").strip()
            section_id = str(item.get("sectionId") or "").strip()
            if not document_id or not section_id:
                continue
            if db.get(ContentDocument, document_id) is None:
                raise HTTPException(400, f"Unknown page: {document_id}")
            db.add(SectionPlacement(
                id="plc_" + _uuid.uuid4().hex[:12],
                product_id=payload.productId,
                product_slug=str(product.get("slug") or ""),
                document_id=document_id,
                section_id=section_id,
                section_type="product_carousel",
                price=float(item.get("price") or 0),
                compare_at=float(item.get("compareAt") or 0),
                quantity=0,
                position=int(item.get("position") or written + 1),
                config={"label": str(item.get("label") or "")},
                active=True,
            ))
            written += 1
        db.commit()
        return {"ok": True, "count": written}
