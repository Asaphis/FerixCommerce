"""Seller workspace API: /merchant/*

Every shape here matches WebPhase/merchant/lib/api.ts exactly, so the seller
frontend works against the real database without a single UI change.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math
import os
import re
from urllib.parse import urlparse
from typing import Optional

from fastapi import APIRouter, Body, File, Form, Header, HTTPException, Query, Request, UploadFile
from notifications import order_status
from pydantic import BaseModel, Field
from sqlalchemy import select

from core import (
    AuditLog, ContentDocument, ContentVersion, FlashSale, FlashSaleItem,
    InventoryLog, MediaAsset, MerchantProfileRequest, Order, Payout, Review, SessionLocal, StaffSession,
    audit, aware, collections as all_collections, categories as all_categories, find_category, find_merchant, find_product,
    hash_password, iso, issue_staff_session, merchant_follower_count,
    merchants as all_merchants, new_id, now, permissions_for, products as all_products,
    is_seller_marketplace_product, is_seller_product, put_row, remove_media_blob,
    seller_catalog_products, seller_products,
    require_permission, require_staff, rows_of, storage_info, sync_pending_media,
    upload_media_blob, validate_media_upload, verify_password, media_json, seller_promotion_product_available,
)

router = APIRouter(prefix="/merchant", tags=["merchant"])

from cms_sections import is_safe_media_url

CARRIERS = ["DHL", "FedEx", "UPS", "GIG Logistics", "Aramex", "Local courier", "Store pickup"]
CATEGORY_LABELS = {
    "audio": "Audio", "electronics": "Electronics", "fashion": "Fashion", "home": "Home",
    "gaming": "Gaming", "beauty": "Beauty", "grocery": "Grocery", "sports": "Sports",
    "office": "Office", "kids": "Kids",
}
TEMPLATES = ["Atelier", "Terminal", "Boutique", "Gallery", "Depot"]
PAID_PAYMENT_STATES = {"paid", "captured", "succeeded", "settled"}


# ── Payload models ─────────────────────────────────────────────────────────

class LoginIn(BaseModel):
    email: str
    password: str


class ProductIn(BaseModel):
    id: Optional[str] = None
    title: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    price: Optional[float] = None
    compareAt: Optional[float] = None
    # Declared by the seller. Absent means unknown, never "invented from price".
    cost: Optional[float] = None
    stock: Optional[int] = None
    status: Optional[str] = None
    store: Optional[bool] = None
    marketplace: Optional[bool] = None
    sku: Optional[str] = None
    bullets: Optional[list[str]] = None
    tags: Optional[list[str]] = None
    collections: Optional[list[str]] = None
    images: Optional[list[str]] = None
    variants: Optional[list[dict]] = None
    seoTitle: Optional[str] = None
    seoDescription: Optional[str] = None
    lowStockAt: Optional[int] = None
    slug: Optional[str] = None
    shipping_amount: Optional[float] = None
    estimated_delivery_days: Optional[int] = None
    package_weight: Optional[float] = None
    package_dimensions: Optional[str] = None
    shipping_origin: Optional[str] = None
    section_tags: Optional[list[str]] = None
    section_terms: Optional[dict[str, dict]] = None
    brandId: Optional[str] = None


class StockIn(BaseModel):
    id: str
    delta: int
    reason: str = "Manual adjustment"


class StatusIn(BaseModel):
    id: str
    fulfillment: str
    carrier: Optional[str] = None
    tracking: Optional[str] = None


class SettingsIn(BaseModel):
    customDomain: Optional[str] = None
    marketplaceEnabled: Optional[bool] = None
    accent: Optional[str] = None
    template: Optional[str] = None
    lowStockAt: Optional[int] = None
    autoFulfil: Optional[bool] = None
    orderEmails: Optional[bool] = None
    payoutCadence: Optional[str] = None


class ProfileRequestIn(BaseModel):
    name: str
    tagline: str = ""
    about: str = ""
    location: str = ""
    logo: str = ""
    businessName: str = ""
    businessEmail: str = ""
    businessPhone: str = ""
    addressLine1: str = ""
    addressLine2: str = ""
    city: str = ""
    region: str = ""
    postalCode: str = ""
    country: str = ""
    website: str = ""
    showBusinessEmail: bool = False
    showPhone: bool = False


class MediaIn(BaseModel):
    url: str
    kind: str = "image"
    alt: str = ""
    folder: str = "store"
    publicId: str = ""
    width: int = 0
    height: int = 0


class StorefrontIn(BaseModel):
    sections: Optional[list[dict]] = None
    theme: Optional[dict] = None
    navigation: Optional[list[dict]] = None
    pages: Optional[list[dict]] = None
    status: Optional[str] = None


class PromotionIn(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    headline: Optional[str] = None
    bannerUrl: Optional[str] = None
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None
    status: Optional[str] = None
    items: Optional[list[dict]] = None


# ── Helpers ────────────────────────────────────────────────────────────────

def _finite_nonnegative(value, label: str, *, integer: bool = False):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise HTTPException(422, f"{label} must be a finite non-negative number")
    if not math.isfinite(number) or number < 0 or (integer and not number.is_integer()):
        raise HTTPException(422, f"{label} must be a finite non-negative number")
    return int(number) if integer else number


def _session(token: Optional[str]) -> str:
    if not token:
        raise HTTPException(401, "Please sign in as a merchant to continue")
    return token


def _merchant_or_404(db, merchant_id: str) -> dict:
    merchant = find_merchant(db, merchant_id)
    if not merchant:
        raise HTTPException(404, "Merchant not found")
    return merchant


def _own_products(db, merchant_id: str) -> list[dict]:
    return seller_products(db, merchant_id)


def _catalog_products(db, merchant_id: str) -> list[dict]:
    """The seller's whole library: Ferixas submissions and own-website products alike.

    A product the seller keeps for their own website is still theirs to find, edit
    and move onto Ferixas later, so the workspace lists every seller-owned record
    and lets the channel filters separate the two destinations.
    """
    return seller_catalog_products(db, merchant_id)


def _product_options(db) -> dict:
    from core import is_assignable_product_section
    from cms_sections import presentation_of, product_config_schema, is_safe_media_url

    categories = [c for c in all_categories(db) if c.get("visible", True)]
    brands = [b for b in rows_of(db, "brand") if b.get("visible", True)]
    # Collections remain readable for old records, but are no longer a separate
    # seller-placement workflow. CMS product sections are the destination.
    collections = []
    sections = []
    product_section_types = {"product_carousel", "product_grid"}
    for document in db.scalars(select(ContentDocument)).all():
        if document.owner_type != "platform":
            continue
        # A page being edited still carries the sections a seller may be asked to fill,
        # so it is offered with its state shown rather than hidden without explanation.
        draft = db.scalar(
            select(ContentVersion)
            .where(ContentVersion.document_id == document.id, ContentVersion.status == "draft")
            .order_by(ContentVersion.version.desc())
        )
        source = (draft.data if draft is not None else document.data) or {}
        page_status = "draft" if draft is not None else document.status
        for section in source.get("sections", []):
            section_type = str(section.get("type") or "")
            if section_type in product_section_types and is_assignable_product_section(document, section):
                sections.append({
                    "value": f"{document.id}__{section.get('id')}",
                    "name": section.get("name") or section.get("title") or section.get("type"),
                    "documentTitle": document.title,
                    "documentType": document.document_type,
                    "sectionType": section_type,
                    "source": "assigned",
                    # Everything listed here is a section a person fills by hand.
                    # The schema tells the form which extra fields this particular
                    # section asks for: a Flash Sale wants a price and its own
                    # window, a plain product row wants nothing.
                    "selectionMode": "manual",
                    "presentation": presentation_of(section),
                    "productConfigSchema": product_config_schema(section),
                    "startsAt": section.get("startsAt"),
                    "endsAt": section.get("endsAt"),
                    "status": page_status,
                })
    return {"categories": categories, "brands": brands, "collections": collections, "sections": sections}


def _validated_section_terms(section_tags: list[str], raw_terms, options: dict) -> dict[str, dict]:
    """Keep only schema-approved placement fields for the seller's selected sections."""
    from cms_sections import is_safe_css_color, moment_of

    by_value = {str(section.get("value") or ""): section for section in options.get("sections", [])}
    supplied = raw_terms if isinstance(raw_terms, dict) else {}
    clean_by_section: dict[str, dict] = {}
    for value in dict.fromkeys(section_tags):
        section = by_value.get(value)
        if not section:
            raise HTTPException(400, "Choose only active product sections from the Ferix CMS.")
        schema = {
            str(field.get("key")): field
            for field in section.get("productConfigSchema", [])
            if isinstance(field, dict) and field.get("key")
        }
        raw_fields = supplied.get(value, {})
        raw_fields = raw_fields if isinstance(raw_fields, dict) else {}
        clean: dict = {}
        for key, raw in raw_fields.items():
            field = schema.get(str(key))
            if not field:
                raise HTTPException(400, "A product section received an unsupported placement field.")
            if raw is None or not str(raw).strip():
                continue
            kind = str(field.get("kind") or "text")
            if kind == "number":
                try:
                    number = float(raw)
                except (TypeError, ValueError):
                    raise HTTPException(422, f"Enter a valid number for {field.get('label') or key}.")
                if not math.isfinite(number) or number < 0:
                    raise HTTPException(422, f"Enter a valid non-negative number for {field.get('label') or key}.")
                clean[str(key)] = int(number) if str(key) in {"position", "quantity"} and number.is_integer() else number
            elif kind == "datetime":
                moment = moment_of(raw)
                if moment is None:
                    raise HTTPException(422, f"Enter a valid date and time for {field.get('label') or key}.")
                clean[str(key)] = moment.isoformat()
            elif kind == "color":
                color = str(raw).strip()
                if not is_safe_css_color(color, allow_gradient=bool(field.get("allowGradient"))):
                    raise HTTPException(422, f"Choose a valid colour for {field.get('label') or key}.")
                clean[str(key)] = color
            else:
                clean[str(key)] = str(raw).strip()
        for key, field in schema.items():
            if field.get("required") and key not in clean:
                raise HTTPException(422, f"{field.get('label') or key} is required for {section.get('name') or 'this section'}.")
        if clean:
            clean_by_section[value] = clean
    return clean_by_section


def _merchant_orders(db, merchant_id: str) -> list[Order]:
    rows = db.scalars(select(Order).order_by(Order.placed_at.desc())).all()
    return [r for r in rows
            if str((r.data or {}).get("channel") or "").lower() == "marketplace"
            and any(i.get("merchantId") == merchant_id for i in (r.data or {}).get("items", []))]


def _merchant_product_units(db, merchant_id: str, days: Optional[int] = None) -> dict[str, int]:
    """Count units from persisted, non-cancelled order lines, never legacy demo sales metadata."""
    today = now().date()
    counts: dict[str, int] = {}
    for row in _merchant_orders(db, merchant_id):
        data = row.data or {}
        if str(data.get("payment") or "pending").lower() not in PAID_PAYMENT_STATES:
            continue
        if data.get("fulfillment") == "cancelled":
            continue
        if days is not None and (today - _date(data.get("placedAt", iso(row.placed_at)))).days >= days:
            continue
        for item in data.get("items", []):
            if item.get("merchantId") != merchant_id:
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


def _customer_of(db, order_row: Order) -> dict:
    from core import User
    user = db.get(User, order_row.user_id)
    address = (order_row.data or {}).get("address") or {}
    if not user:
        return {"id": order_row.user_id, "name": "Guest shopper", "email": "", "phone": "", "location": ""}
    return {
        "id": user.id, "name": user.name, "email": user.email, "phone": user.phone,
        "location": ", ".join(filter(None, [address.get("city"), address.get("country")])) or "—",
        "since": iso(user.created_at), "segment": "returning",
    }


def _merchant_order(db, row: Order, merchant_id: str) -> dict:
    """One order as this merchant sees it: only their items, only their money."""
    data = row.data or {}
    merchant = find_merchant(db, merchant_id) or {}
    try:
        commission_pct = float(merchant.get("commissionPct", 10))
    except (TypeError, ValueError):
        commission_pct = 10.0
    payment = str(data.get("payment") or "pending").lower()
    channel = str(data.get("channel") or "unknown").lower()
    paid = payment in PAID_PAYMENT_STATES
    items = [i for i in data.get("items", []) if i.get("merchantId") == merchant_id]
    subtotal = round(sum(i["price"] * i["qty"] for i in items), 2)
    ratio = (subtotal / data["subtotal"]) if data.get("subtotal") else 1
    shipping = round((data.get("shipping") or 0) * ratio, 2)
    tax = round((data.get("tax") or 0) * ratio, 2)
    total = round(subtotal + shipping + tax, 2)
    return {
        "id": data.get("id", row.id),
        "number": data.get("number", row.id),
        "placedAt": data.get("placedAt", iso(row.placed_at)),
        "channel": channel if channel in {"marketplace", "store"} else "unknown",
        "customer": _customer_of(db, row) if paid else {
            "id": "", "name": "Payment pending", "email": "", "phone": "", "location": "",
        },
        "items": items,
        "subtotal": subtotal, "shipping": shipping, "tax": tax, "total": total,
        "commission": round(subtotal * commission_pct / 100, 2) if payment in PAID_PAYMENT_STATES and channel == "marketplace" else 0.0,
        "payment": payment,
        "fulfillment": data.get("fulfillment", "processing"),
        "carrier": data.get("carrier"), "tracking": data.get("tracking"),
        "address": (data.get("address") or {
            "label": "Home", "name": "—", "phone": "", "line1": "—", "line2": None,
            "city": "—", "region": "", "postcode": "", "country": "—",
        }) if paid else {
            "label": "Hidden until payment is confirmed", "name": "—", "phone": "", "line1": "—",
            "line2": None, "city": "—", "region": "", "postcode": "", "country": "—",
        },
        "note": data.get("note") if paid else None,
        "timeline": data.get("timeline", []),
    }


def _money_series(db, merchant_id: str, days: int) -> list[dict]:
    today = now().date()
    series = []
    orders = [
        order for order in (_merchant_order(db, r, merchant_id) for r in _merchant_orders(db, merchant_id))
        if order.get("payment") in PAID_PAYMENT_STATES and order.get("fulfillment") != "cancelled"
    ]
    for offset in range(days - 1, -1, -1):
        day = today - timedelta(days=offset)
        label = day.isoformat()
        matching = [o for o in orders if str(o["placedAt"])[:10] == label]
        series.append({
            "date": label,
            "revenue": round(sum(o["total"] for o in matching), 2),
            "orders": len(matching),
        })
    return series


def _merchant_settings(db, merchant: dict) -> dict:
    stored = merchant.get("settings") or {}
    return {
        "name": merchant.get("name", ""),
        "tagline": merchant.get("tagline", ""),
        "about": merchant.get("about", ""),
        "location": merchant.get("location", ""),
        "customDomain": merchant.get("customDomain") or "",
        "marketplaceEnabled": merchant.get("marketplaceEnabled", True),
        "accent": (merchant.get("brand") or {}).get("accent", "#c8ff3d"),
        "template": (merchant.get("brand") or {}).get("template", TEMPLATES[0]),
        "lowStockAt": stored.get("lowStockAt", 8),
        "autoFulfil": stored.get("autoFulfil", False),
        "orderEmails": stored.get("orderEmails", True),
        "payoutCadence": stored.get("payoutCadence", merchant.get("payoutCadence", "Monthly")),
    }


def _merchant_profile(merchant: dict) -> dict:
    """Seller-owned profile data; contact/address fields remain private by default."""
    return {
        "name": merchant.get("name", ""), "tagline": merchant.get("tagline", ""),
        "about": merchant.get("about", ""), "location": merchant.get("location", ""),
        "logo": merchant.get("logo", ""),
        "businessName": merchant.get("businessName", ""),
        "businessEmail": merchant.get("businessEmail", ""),
        "businessPhone": merchant.get("businessPhone", ""),
        "addressLine1": merchant.get("addressLine1", ""),
        "addressLine2": merchant.get("addressLine2", ""),
        "city": merchant.get("city", ""), "region": merchant.get("region", ""),
        "postalCode": merchant.get("postalCode", ""), "country": merchant.get("country", ""),
        "website": merchant.get("website", ""),
        "showBusinessEmail": bool(merchant.get("showBusinessEmail", False)),
        "showPhone": bool(merchant.get("showPhone", False)),
    }


def _profile_request_json(request: Optional[MerchantProfileRequest]) -> Optional[dict]:
    if request is None:
        return None
    return {
        "id": request.id, "profile": request.profile or {}, "status": request.status,
        "note": request.note or "", "submittedBy": request.submitted_by,
        "submittedAt": iso(request.submitted_at), "reviewedBy": request.reviewed_by,
        "reviewedAt": iso(request.reviewed_at) if request.reviewed_at else None,
    }


def _merchant_card(db, merchant: dict) -> dict:
    card = dict(merchant)
    card.pop("settings", None)
    card["productCount"] = len(_own_products(db, merchant["id"]))
    return card


# ── Session ────────────────────────────────────────────────────────────────

@router.post("/login")
def login(payload: LoginIn):
    with SessionLocal() as db:
        from core import StaffUser
        email = payload.email.strip().lower()
        staff = db.scalar(select(StaffUser).where(StaffUser.email == email, StaffUser.subject_type == "merchant"))
        if not staff or not verify_password(payload.password, staff.password_hash):
            raise HTTPException(401, "Those credentials do not match a seller account")

        # A store that has been suspended or blocked may not trade, and signing in
        # to a workspace you are barred from is the first thing a suspension is
        # meant to stop. A store still under review may sign in and prepare its
        # catalogue; it simply cannot go live until it is approved.
        # The role's definition is authoritative, as on the operator side.
        from core import ROLE_PERMISSIONS, permissions_for

        if staff.role in ROLE_PERMISSIONS:
            fresh = permissions_for(staff.role)
            if list(staff.permissions or []) != fresh:
                staff.permissions = fresh
                db.commit()

        from core import find_merchant

        store = find_merchant(db, staff.subject_id)
        status = str((store or {}).get("status") or "").lower()
        if status in ("suspended", "blocked", "disabled"):
            raise HTTPException(403, "That store is not active. Contact the platform.")
        merchant = _merchant_or_404(db, staff.subject_id)
        token = issue_staff_session(db, staff)
        db.commit()
        return {"token": token, "merchant": _merchant_card(db, merchant)}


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
        staff = require_staff(db, session, "merchant")
        merchant = find_merchant(db, staff.subject_id)
        return {"merchant": _merchant_card(db, merchant) if merchant else None}


# ── Dashboard ──────────────────────────────────────────────────────────────

@router.get("/dashboard")
def dashboard(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.analytics.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        owned = _own_products(db, merchant["id"])
        settings = _merchant_settings(db, merchant)
        orders = [_merchant_order(db, r, merchant["id"]) for r in _merchant_orders(db, merchant["id"])]
        confirmed_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES]

        statuses: dict[str, int] = {}
        for order in confirmed_orders:
            statuses[order["fulfillment"]] = statuses.get(order["fulfillment"], 0) + 1

        paid_orders = [o for o in confirmed_orders if o.get("fulfillment") != "cancelled"]
        today = now().date()
        def window(days: int) -> list[dict]:
            return [o for o in paid_orders if (today - _date(o["placedAt"])).days < days]
        revenue_total = round(sum(o["total"] for o in paid_orders), 2)
        rev30 = round(sum(o["total"] for o in window(30)), 2)
        sold30 = _merchant_product_units(db, merchant["id"], 30)
        low_stock = [p for p in owned if p.get("stock", 0) <= settings["lowStockAt"]]

        summary = {
            "revenueTotal": revenue_total,
            "revenueToday": round(sum(o["total"] for o in window(1)), 2),
            "revenue7d": round(sum(o["total"] for o in window(7)), 2),
            "revenue30d": rev30,
            "ordersTotal": len(paid_orders),
            "orders30d": len(window(30)),
            "commission30d": round(sum(o["commission"] for o in window(30)), 2),
            "averageOrder": round(revenue_total / len(paid_orders), 2) if paid_orders else 0.0,
        }
        customers = {o["customer"]["id"] for o in paid_orders}
        activity = []
        for log in db.scalars(select(InventoryLog).where(InventoryLog.merchant_id == merchant["id"]).order_by(InventoryLog.created_at.desc()).limit(6)).all():
            activity.append({"id": log.id, "label": "Stock adjusted", "detail": f"{log.reason} · {log.delta:+d}", "at": iso(log.created_at), "tone": "amber"})
        for order in confirmed_orders[:5]:
            activity.append({"id": f"act_{order['id']}", "label": f"Order {order['number']}", "detail": f"{order['customer']['name']} · {order['channel']}", "at": order["placedAt"], "tone": "mint"})
        activity.sort(key=lambda a: a["at"], reverse=True)

        return {
            "merchant": _merchant_card(db, merchant),
            "profile": _merchant_profile(merchant),
            "profileRequest": _profile_request_json(db.scalar(
                select(MerchantProfileRequest).where(MerchantProfileRequest.merchant_id == merchant["id"])
                .order_by(MerchantProfileRequest.submitted_at.desc())
            )),
            "settings": settings,
            "summary": summary,
            "statuses": statuses,
            "counts": {
                "products": len(owned),
                "published": sum(p.get("status") == "approved" and (p.get("channels") or {}).get("marketplace") is True for p in owned),
                "drafts": sum(p.get("status") == "draft" for p in owned),
                "lowStock": len(low_stock),
                "customers": len(customers),
                "followers": merchant_follower_count(db, merchant["id"]),
                "marketplaceOrders": len(confirmed_orders),
            },
            "traffic": {
                "storeVisitors": None,
                "marketplaceImpressions": None,
                "conversionStore": None,
                "conversionMarketplace": None,
                "sold30d": sum(sold30.values()),
            },
            "lowStock": [{"id": p["id"], "title": p["title"], "sku": p.get("sku", ""), "stock": p.get("stock", 0), "slug": p["slug"]} for p in low_stock[:6]],
            "recentOrders": confirmed_orders[:6],
            "activity": activity[:8],
        }


def _date(value: str):
    from datetime import date as _d
    try:
        return _d.fromisoformat(str(value)[:10])
    except Exception:
        return now().date()


# ── Products ───────────────────────────────────────────────────────────────

@router.get("/products")
def products(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    search: Optional[str] = None, status: Optional[str] = None, sort: Optional[str] = None,
    channel: Optional[str] = None, category: Optional[str] = None,
):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        sold30 = _merchant_product_units(db, merchant["id"], 30)
        items = [dict(p, sold30d=sold30.get(p["id"], 0)) for p in _catalog_products(db, merchant["id"])]
        low_at = _merchant_settings(db, merchant)["lowStockAt"]

        if search:
            q = search.lower()
            items = [p for p in items if q in p["title"].lower() or q in p.get("sku", "").lower()]
        if status and status != "all":
            items = [p for p in items if p.get("status") == status]
        if category and category != "all":
            items = [p for p in items if p.get("category") == category]
        if channel == "store":
            items = [p for p in items if (p.get("channels") or {}).get("store")]
        elif channel == "marketplace":
            items = [p for p in items if (p.get("channels") or {}).get("marketplace")]

        if sort == "price-asc":
            items.sort(key=lambda p: p.get("price", 0))
        elif sort == "price-desc":
            items.sort(key=lambda p: -p.get("price", 0))
        elif sort == "stock":
            items.sort(key=lambda p: p.get("stock", 0))
        elif sort == "sold":
            items.sort(key=lambda p: -p.get("sold30d", 0))
        else:
            items.sort(key=lambda p: p.get("createdAt", ""), reverse=True)

        all_owned = _catalog_products(db, merchant["id"])
        return {
            "items": items,
            "total": len(items),
            "counts": {
                "all": len(all_owned),
                "approved": sum(p.get("status") == "approved" for p in all_owned),
                "pending_review": sum(p.get("status") == "pending_review" for p in all_owned),
                "rejected": sum(p.get("status") == "rejected" for p in all_owned),
                "draft": sum(p.get("status") == "draft" for p in all_owned),
                "archived": sum(p.get("status") == "archived" for p in all_owned),
                "lowStock": sum(p.get("stock", 0) <= low_at for p in all_owned),
            },
            "categories": sorted({p.get("category") for p in all_owned if p.get("category")}),
            "lowStockAt": low_at,
        }


@router.get("/product/options")
def product_options(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        _merchant_or_404(db, staff.subject_id)
        return _product_options(db)


@router.get("/product")
def product(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    slug: Optional[str] = Query(None),
    id: Optional[str] = Query(None),
):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        lookup = str(id or slug or "").strip()
        if not lookup:
            raise HTTPException(400, "A product slug or id is required")
        found = find_product(db, lookup)
        if not found or not is_seller_product(found, merchant["id"]):
            raise HTTPException(404, "Product not found in your catalogue")
        sold_all = _merchant_product_units(db, merchant["id"])
        sold30 = _merchant_product_units(db, merchant["id"], 30)
        product_data = {**found, "sold30d": sold30.get(found["id"], 0), "views30d": None}
        history = _seller_product_history(db, found, merchant["id"])
        return {
            "product": product_data,
            "stock": found.get("stock", 0),
            "sold": sold_all.get(found["id"], 0),
            "lowStockAt": _merchant_settings(db, merchant)["lowStockAt"],
            "categories": sorted({p.get("category") for p in _own_products(db, merchant["id"]) if p.get("category")}) or [found.get("category")],
            "history": history,
        }


def _seller_product_history(db, product: dict, merchant_id: str) -> list[dict]:
    """Return a small, owner-scoped timeline from immutable audit/inventory events."""
    labels = {
        "product.create": "Submitted for review",
        "product.submit": "Resubmitted for review",
        "product.update": "Listing updated and sent for review",
        "product.approve": "Listing approved",
        "product.changes": "Changes requested",
        "product.reject": "Listing rejected",
        "product.archive": "Listing archived",
        "product.destination": "Destination changed",
        "merchant.product.update": "Listing updated by Admin",
        "merchant.product.archive": "Listing archived by Admin",
        "merchant.product.restore": "Listing restored by Admin",
        "product.section": "Marketplace placement updated",
        "product.section.remove": "Marketplace placement removed",
        "product.sections.replace": "Marketplace placements updated",
    }
    product_id = str(product.get("id") or "")
    slug = str(product.get("slug") or "")
    targets = {value for value in (product_id, slug) if value}
    if not targets:
        return []
    cutoff = None
    try:
        created = datetime.fromisoformat(str(product.get("createdAt") or "").replace("Z", "+00:00"))
        cutoff = aware(created)
    except (TypeError, ValueError) as error:
        # Swallowing this hid real failures: say what happened and carry on.
        print(f"[ferixas] ignored {type(error).__name__}: {error}")

    events: list[dict] = []
    audit_rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.target.in_(targets), AuditLog.action.in_(tuple(labels)))
        .order_by(AuditLog.created_at.desc())
        .limit(200)
    ).all()
    for row in audit_rows:
        happened = aware(row.created_at)
        # Slug-targeted legacy events must not bleed into a later listing if a
        # removed slug is ever reused. Product creation time is the lower bound.
        if cutoff and happened < cutoff:
            continue
        event = {
            "id": row.id,
            "label": labels[row.action],
            "actor": "Admin" if row.actor_type == "admin" else "Seller",
            "at": iso(happened),
            "detail": str(row.detail or "")[:300] if row.action in {"product.changes", "product.reject"} else "",
            "_sort": happened,
        }
        events.append(event)

    inventory_rows = db.scalars(
        select(InventoryLog)
        .where(InventoryLog.product_id == product_id, InventoryLog.merchant_id == merchant_id)
        .order_by(InventoryLog.created_at.desc())
        .limit(100)
    ).all()
    for row in inventory_rows:
        happened = aware(row.created_at)
        events.append({
            "id": row.id,
            "label": "Stock adjusted",
            "actor": "Seller",
            "at": iso(happened),
            "detail": f"{row.delta:+d} units · {row.reason}"[:300],
            "_sort": happened,
        })

    events.sort(key=lambda item: item["_sort"], reverse=True)
    for event in events:
        event.pop("_sort", None)
    return events[:100]


def _slugify(value: str) -> str:
    keep = [c.lower() if c.isalnum() else "-" for c in value.strip()]
    slug = "".join(keep)
    while "--" in slug:
        slug = slug.replace("--", "-")
    return slug.strip("-") or new_id("item", 6)


@router.post("/product")
def create_product(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: ProductIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        if not payload.title:
            raise HTTPException(400, "A product needs a title")
        
        if not payload.marketplace and not payload.store:
            raise HTTPException(400, "Seller product submissions must be assigned to the Ferixas marketplace.")
        
        if not payload.marketplace:
            raise HTTPException(400, "Enable the Ferixas marketplace listing to submit this product for review.")
        options = _product_options(db)
        if not payload.category or not payload.category.strip():
            raise HTTPException(400, "Choose a category managed by Ferixas.")
        category = next((c for c in options["categories"] if c.get("slug") == payload.category), None)
        if not category:
            raise HTTPException(400, "Choose a category managed by Ferixas.")
        brand = next((b for b in options["brands"] if b.get("id") == payload.brandId or b.get("slug") == payload.brandId), None) if payload.brandId else None
        if payload.brandId and not brand:
            raise HTTPException(400, "Choose a brand managed by Ferixas, or leave it unassigned.")
        price = _finite_nonnegative(payload.price, "Price") or 0.0
        compare_at = _finite_nonnegative(payload.compareAt, "Compare-at price")
        stock = _finite_nonnegative(payload.stock, "Stock", integer=True) or 0
        low_stock = _finite_nonnegative(payload.lowStockAt, "Low-stock threshold", integer=True) if payload.lowStockAt is not None else 8
        for value, label in ((payload.shipping_amount, "Shipping amount"), (payload.package_weight, "Package weight"), (payload.estimated_delivery_days, "Estimated delivery days")):
            _finite_nonnegative(value, label, integer=label.startswith("Estimated"))
        if compare_at is not None and compare_at < price:
            raise HTTPException(422, "Compare-at price cannot be lower than price")
        allowed_sections = {section["value"] for section in options["sections"]}
        section_tags = list(dict.fromkeys(payload.section_tags or []))
        if any(section not in allowed_sections for section in section_tags):
            raise HTTPException(400, "Choose only active product sections from the Ferixas CMS.")
        section_terms = _validated_section_terms(section_tags, payload.section_terms, options)
        # Seller-facing policy: the slug is generated once from the first title and
        # remains stable on edits. Do not accept a caller-supplied create slug.
        slug = _slugify(payload.title)
        if find_product(db, slug):
            slug = f"{slug}-{new_id('x', 4)}"
        # A listing without a photograph cannot be reviewed or published. This
        # service used to invent three placeholder images instead, so an empty
        # submission was indistinguishable from a complete one in the queue.
        images = [str(image).strip() for image in (payload.images or []) if str(image or "").strip()]
        if not images:
            raise HTTPException(
                422,
                "Add at least one product image: a listing with no photo cannot be reviewed or published.",
            )
        product = {
            "id": new_id("prd"), "slug": slug, "title": payload.title,
            "merchantId": merchant["id"], "merchantName": merchant["name"], "merchantSlug": merchant["slug"],
            "category": payload.category or "",
            "brandId": brand.get("id") if brand else None,
            "brandSlug": brand.get("slug") if brand else None,
            "brandName": brand.get("name") if brand else None,
            "description": payload.description or "",
            "bullets": payload.bullets or [], "tags": payload.tags or [],
            "collections": payload.collections or [],
            "images": images,
            "plates": [], "price": price,
            # Cost of goods is a fact the seller declares, not something this
            # service can derive from price. It used to be invented as 62% of
            # price, which then flowed into margin reporting as if real.
            "compareAt": compare_at, "discount": None, "cost": payload.cost,
            "sku": payload.sku or f"{merchant['slug'][:3].upper()}-{new_id('', 5).upper()}",
            "stock": stock, "lowStockAt": low_stock,
            "rating": 0.0, "ratingBreakdown": {}, "reviewCount": 0,
            "variants": payload.variants or [], "status": "pending_review",
            "reviewStatus": "in_review", "reviewNote": "",
            # A seller submission is always a Ferixas Marketplace listing awaiting
            # review. The optional second destination is the seller's own website:
            # recorded on the same record now, live when Studio ships.
            "channels": {"store": bool(payload.store), "marketplace": True},
            "createdAt": iso(now()), "updatedAt": iso(now()), "sold30d": 0, "views30d": 0,
            "seoTitle": payload.seoTitle or payload.title,
            "seoDescription": payload.seoDescription or (payload.description or "")[:155],
            "origin": "merchant",
            "shipping_amount": payload.shipping_amount,
            "estimated_delivery_days": payload.estimated_delivery_days,
            "package_weight": payload.package_weight,
            "package_dimensions": payload.package_dimensions,
            "shipping_origin": payload.shipping_origin,
            "section_tags": section_tags,
            "placementRequests": section_tags,
            "placementTerms": section_terms,
            "placementStatus": "pending_review" if section_tags else "none",
            "submittedAt": iso(now()), "submittedBy": staff.email,
        }
        put_row(db, "product", slug, product)
        audit(db, "merchant", staff.email, "product.create", product["slug"], product["title"])
        db.commit()
        return {"product": product}


@router.patch("/product")
def update_product(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: ProductIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        target = find_product(db, payload.id or payload.slug or "")
        if not target or not is_seller_marketplace_product(target, merchant["id"]):
            raise HTTPException(404, "Product not found in your catalogue")
        updated = dict(target)
        options = _product_options(db)
        category = next((c for c in options["categories"] if c.get("slug") == payload.category), None) if payload.category else None
        if payload.category is not None and not category:
            raise HTTPException(400, "Choose a category managed by Ferixas.")
        brand = next((b for b in options["brands"] if b.get("id") == payload.brandId or b.get("slug") == payload.brandId), None) if payload.brandId else None
        if payload.brandId and not brand:
            raise HTTPException(400, "Choose a brand managed by Ferixas, or leave it unassigned.")
        allowed_sections = {section["value"] for section in options["sections"]}
        if payload.section_tags is not None and any(section not in allowed_sections for section in payload.section_tags):
            raise HTTPException(400, "Choose only active product sections from the Ferixas CMS.")
        if payload.price is not None:
            updated["price"] = _finite_nonnegative(payload.price, "Price")
        if payload.compareAt is not None:
            updated["compareAt"] = _finite_nonnegative(payload.compareAt, "Compare-at price")
        elif "compareAt" in payload.model_fields_set:
            updated["compareAt"] = None
        if payload.stock is not None:
            updated["stock"] = _finite_nonnegative(payload.stock, "Stock", integer=True)
        for value, label in ((payload.shipping_amount, "Shipping amount"), (payload.package_weight, "Package weight"), (payload.estimated_delivery_days, "Estimated delivery days")):
            _finite_nonnegative(value, label, integer=label.startswith("Estimated"))
        updated["status"] = "pending_review"
        updated["reviewStatus"] = "in_review"
        updated["reviewNote"] = ""
        updated["submittedAt"] = iso(now())
        updated["submittedBy"] = staff.email

        for field in ("title", "category", "description", "sku", "compareAt",
                      "bullets", "tags", "collections", "images", "variants",
                      "seoTitle", "seoDescription", "lowStockAt", "shipping_amount",
                      "estimated_delivery_days", "package_weight", "package_dimensions",
                      "shipping_origin", "section_tags"):
            value = getattr(payload, field, None)
            if field in payload.model_fields_set:
                updated[field] = value
        if "images" in payload.model_fields_set:
            # An edit must not be able to strip the last photo from a listing.
            kept = [str(image).strip() for image in (payload.images or []) if str(image or "").strip()]
            if not kept:
                raise HTTPException(
                    422,
                    "Keep at least one product image: a listing with no photo cannot be reviewed or published.",
                )
            updated["images"] = kept
        if payload.section_tags is not None:
            updated["placementRequests"] = list(dict.fromkeys(payload.section_tags))
            updated["placementStatus"] = "pending_review" if payload.section_tags else "none"
        if payload.section_tags is not None or payload.section_terms is not None:
            requested_sections = list(dict.fromkeys(
                payload.section_tags if payload.section_tags is not None
                else updated.get("placementRequests") or updated.get("section_tags") or []
            ))
            term_values = payload.section_terms if payload.section_terms is not None else target.get("placementTerms")
            updated["placementTerms"] = _validated_section_terms(requested_sections, term_values, options)

        if payload.category is not None:
            updated["category"] = payload.category or ""
        if payload.brandId is not None:
            updated["brandId"] = brand.get("id") if brand else None
            updated["brandSlug"] = brand.get("slug") if brand else None
            updated["brandName"] = brand.get("name") if brand else None
        stored_channels = target.get("channels") or {}
        updated["channels"] = {
            "store": bool(payload.store) if payload.store is not None else bool(stored_channels.get("store")),
            "marketplace": True,
        }
        updated["updatedAt"] = iso(now())
        updated["id"] = target.get("id")
        updated["merchantId"] = merchant["id"]
        updated["slug"] = target.get("slug")
        put_row(db, "product", target["slug"], updated)
        audit(db, "merchant", staff.email, "product.update", target["slug"], updated.get("title", ""))
        db.commit()
        return {"product": updated}


class DestinationIn(BaseModel):
    id: str
    store: Optional[bool] = None
    marketplace: Optional[bool] = None


@router.post("/product/destination")
def set_product_destination(
    payload: DestinationIn = Body(...),
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
):
    """Move one saved product between the two destinations, without re-uploading it.

    Own website: a plain toggle, available immediately.
    Ferixas: turning it on (re)submits the product for Admin review. Turning it off
    withdraws a submission that has not been approved yet; a listing that is already
    live on Ferixas is unlisted by Admin, not silently pulled by the seller.
    """
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        target = find_product(db, payload.id)
        if not target or not is_seller_product(target, merchant["id"]):
            raise HTTPException(404, "Product not found in your catalogue")
        if payload.store is None and payload.marketplace is None:
            raise HTTPException(400, "Choose where this product should be sold")

        updated = dict(target)
        channels = dict(target.get("channels") or {})
        status = str(target.get("status") or "draft")
        notes: list[str] = []

        if payload.store is not None:
            channels["store"] = bool(payload.store)
            notes.append("added to your own website" if payload.store else "removed from your own website")

        if payload.marketplace is not None:
            if payload.marketplace:
                channels["marketplace"] = True
                if status != "approved":
                    tags = list(dict.fromkeys(target.get("section_tags") or []))
                    updated["status"] = "pending_review"
                    updated["reviewStatus"] = "in_review"
                    updated["reviewNote"] = ""
                    updated["submittedAt"] = iso(now())
                    updated["submittedBy"] = staff.email
                    updated["placementRequests"] = tags
                    updated["placementStatus"] = "pending_review" if tags else "none"
                    notes.append("sent to Ferixas for review")
            else:
                if status == "approved":
                    raise HTTPException(
                        400,
                        "This listing is live on Ferixas. Ask Admin to unlist it before moving it to your own website only.",
                    )
                channels["marketplace"] = False
                updated["status"] = "draft"
                updated["reviewStatus"] = "draft"
                updated["placementStatus"] = "none"
                updated["placementRequests"] = []
                updated["submittedAt"] = None
                updated["submittedBy"] = ""
                notes.append("withdrawn from Ferixas review")

        updated["channels"] = channels
        updated["updatedAt"] = iso(now())
        updated["id"] = target.get("id")
        updated["merchantId"] = merchant["id"]
        updated["slug"] = target.get("slug")
        put_row(db, "product", target["slug"], updated)
        audit(db, "merchant", staff.email, "product.destination", updated["slug"], ", ".join(notes) or "no change")
        db.commit()
        return {"product": updated, "message": " and ".join(notes).capitalize() or "Destination unchanged."}


@router.delete("/product")
def delete_product(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        target = find_product(db, str(payload.get("id") or payload.get("slug") or ""))
        if not target or not is_seller_marketplace_product(target, merchant["id"]):
            raise HTTPException(404, "Product not found in your catalogue")
        from core import drop_row, Order, Review, SectionPlacement, Cart, Wishlist, FlashSaleItem, InventoryLog
        product_id = target["id"]
        has_order = any(product_id in {str(i.get("productId") or i.get("product_id") or i.get("id")) for i in (row.data or {}).get("items", []) if isinstance(i, dict)}
                        for row in db.scalars(select(Order)).all())
        has_history = bool(has_order
            or db.scalar(select(Review.id).where(Review.product_id == product_id).limit(1))
            or db.scalar(select(SectionPlacement.id).where(SectionPlacement.product_id == product_id).limit(1))
            or db.scalar(select(FlashSaleItem.id).where(FlashSaleItem.product_id == product_id).limit(1))
            or db.scalar(select(InventoryLog.id).where(InventoryLog.product_id == product_id).limit(1)))
        if has_history:
            archived = dict(target)
            archived["status"] = "archived"
            archived["reviewStatus"] = "archived"
            archived["channels"] = {"store": False, "marketplace": False}
            archived["archivedAt"] = iso(now())
            put_row(db, "product", target["slug"], archived)
            for placement_row in db.scalars(select(SectionPlacement).where(SectionPlacement.product_id == product_id)).all():
                db.delete(placement_row)
            for cart_row in db.scalars(select(Cart)).all():
                cart_row.lines = [line for line in (cart_row.lines or []) if line.get("productId") != product_id]
            for wishlist in db.scalars(select(Wishlist)).all():
                wishlist.product_ids = [value for value in (wishlist.product_ids or []) if value != product_id]
            audit(db, "merchant", staff.email, "product.archive", target["slug"], "Historical references preserved")
            db.commit()
            return {"archived": product_id, "remaining": len(_own_products(db, merchant["id"])), "message": "Product archived because historical references exist; order and review history was preserved."}
        drop_row(db, "product", target["slug"])
        audit(db, "merchant", staff.email, "product.delete", target["slug"], target.get("title", ""))
        db.commit()
        return {"removed": product_id, "remaining": len(_own_products(db, merchant["id"]))}


# ── Inventory ──────────────────────────────────────────────────────────────

@router.get("/inventory")
def inventory(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.inventory.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        low_at = _merchant_settings(db, merchant)["lowStockAt"]
        orders = _merchant_orders(db, merchant["id"])
        sold30 = _merchant_product_units(db, merchant["id"], 30)
        reserved: dict[str, int] = {}
        for row in orders:
            data = row.data or {}
            if str(data.get("payment") or "pending").lower() in PAID_PAYMENT_STATES \
                    and data.get("fulfillment") != "cancelled" \
                    and data.get("fulfillment") in {"processing", "shipped"}:
                for item in data.get("items", []):
                    if item.get("merchantId") == merchant["id"]:
                        reserved[item["productId"]] = reserved.get(item["productId"], 0) + item.get("qty", 0)

        rows = []
        for product in _own_products(db, merchant["id"]):
            stock = product.get("stock", 0)
            held = reserved.get(product["id"], 0)
            available = max(0, stock - held)
            state = "out" if stock <= 0 else ("low" if stock <= low_at else "ok")
            rows.append({
                "id": product["id"], "slug": product["slug"], "title": product["title"],
                "sku": product.get("sku", ""), "stock": stock, "reserved": held,
                "available": available, "sold30d": sold30.get(product["id"], 0),
                "status": product.get("status", "active"), "channels": product.get("channels") or {},
                "category": product.get("category", ""), "state": state,
            })
        rows.sort(key=lambda r: (r["state"] != "out", r["state"] != "low", r["title"]))
        return {
            "rows": rows,
            "lowStockAt": low_at,
            "totals": {
                "skus": len(rows),
                "units": sum(r["stock"] for r in rows),
                "reserved": sum(r["reserved"] for r in rows),
                "low": sum(r["state"] == "low" for r in rows),
                "out": sum(r["state"] == "out" for r in rows),
                "value": round(sum(r["stock"] * next((p.get("price", 0) for p in _own_products(db, merchant["id"]) if p["id"] == r["id"]), 0) for r in rows), 2),
            },
        }


@router.post("/inventory/adjust")
def adjust(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: StockIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.inventory.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        target = find_product(db, payload.id)
        if not target or not is_seller_marketplace_product(target, merchant["id"]):
            raise HTTPException(404, "Product not found in your catalogue")
        updated = dict(target)
        updated["stock"] = max(0, int(target.get("stock", 0)) + payload.delta)
        updated["updatedAt"] = iso(now())
        updated["id"] = target.get("id")
        updated["merchantId"] = merchant["id"]
        updated["slug"] = target.get("slug")
        put_row(db, "product", target["slug"], updated)
        db.add(InventoryLog(id=new_id("inv"), product_id=target["id"], merchant_id=merchant["id"],
                             delta=payload.delta, stock_after=updated["stock"],
                             reason=payload.reason, actor=staff.email))
        audit(db, "merchant", staff.email, "inventory.adjust", target["slug"], f"{payload.delta:+d}")
        db.commit()
        logs = db.scalars(select(InventoryLog).where(InventoryLog.merchant_id == merchant["id"]).order_by(InventoryLog.created_at.desc()).limit(8)).all()
        return {
            "stock": updated["stock"],
            "log": [{"id": l.id, "title": (find_product(db, l.product_id) or {}).get("title", l.product_id),
                     "delta": l.delta, "stock": l.stock_after, "reason": l.reason, "at": iso(l.created_at)} for l in logs],
        }


# ── Orders ─────────────────────────────────────────────────────────────────

@router.get("/orders")
def orders(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    status: Optional[str] = None, channel: Optional[str] = None, search: Optional[str] = None,
):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.orders.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        rows = [_merchant_order(db, r, merchant["id"]) for r in _merchant_orders(db, merchant["id"])]
        counts: dict[str, int] = {"all": len(rows)}
        for order in rows:
            counts[order["fulfillment"]] = counts.get(order["fulfillment"], 0) + 1
        filtered = rows
        if status and status != "all":
            filtered = [o for o in filtered if o["fulfillment"] == status]
        if channel and channel != "all":
            filtered = [o for o in filtered if o["channel"] == channel]
        if search:
            q = search.lower()
            filtered = [o for o in filtered if q in o["number"].lower() or q in o["customer"]["name"].lower() or q in o["customer"]["email"].lower()]
        return {
            "orders": filtered, "total": len(filtered), "counts": counts,
            "revenue": round(sum(o["total"] for o in filtered
                                  if o.get("payment") in PAID_PAYMENT_STATES and o.get("fulfillment") != "cancelled"), 2),
            "awaiting": counts.get("processing", 0),
        }


@router.get("/order")
def order(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.orders.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        for row in _merchant_orders(db, merchant["id"]):
            if row.id == id or (row.data or {}).get("number") == id:
                return {"order": _merchant_order(db, row, merchant["id"]), "carriers": CARRIERS}
        raise HTTPException(404, "Order not found")


@router.post("/orders/status")
def set_status(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: StatusIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.orders.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        if payload.fulfillment not in {"processing", "shipped", "delivered", "cancelled"}:
            raise HTTPException(400, "Unknown fulfilment state")
        for row in _merchant_orders(db, merchant["id"]):
            if row.id == payload.id or (row.data or {}).get("number") == payload.id:
                data = dict(row.data or {})
                payment = str(data.get("payment") or "pending").lower()
                current = str(data.get("fulfillment") or "processing").lower()
                allowed_transitions = {
                    "processing": {"processing", "shipped", "cancelled"},
                    "shipped": {"shipped", "delivered"},
                    "delivered": {"delivered"},
                    "cancelled": {"cancelled"},
                }
                if payload.fulfillment not in allowed_transitions.get(current, set()):
                    raise HTTPException(409, "This order cannot move to that fulfilment state.")
                if payload.fulfillment in {"shipped", "delivered"} and payment not in PAID_PAYMENT_STATES:
                    raise HTTPException(409, "A marketplace order must have confirmed payment before it can be shipped or delivered.")
                if payload.fulfillment == "cancelled" and payment in PAID_PAYMENT_STATES:
                    raise HTTPException(409, "Seller Center cannot cancel a paid order because refunds are not connected. Contact Admin for help.")
                data["fulfillment"] = payload.fulfillment
                if payload.carrier is not None:
                    data["carrier"] = payload.carrier
                if payload.tracking is not None:
                    data["tracking"] = payload.tracking
                timeline = list(data.get("timeline") or [])
                timeline.append({"label": f"Marked {payload.fulfillment}", "at": iso(now())})
                data["timeline"] = timeline
                row.data = data
                # Fulfilment is not evidence of payment capture. Ledger sales
                # entries must be written by a verified payment/settlement flow.
                audit(db, "merchant", staff.email, "order.status", data.get("number", row.id), payload.fulfillment)
                db.commit()
                customer = db.get(User, row.user_id)
                if customer and (customer.settings or {}).get("orderEmails", True):
                    order_status(to=customer.email, name=customer.name, number=data.get("number", row.id), status=payload.fulfillment)
                return {"order": _merchant_order(db, row, merchant["id"])}
        raise HTTPException(404, "Order not found")


# ── Customers ──────────────────────────────────────────────────────────────

@router.get("/customers")
def customers(session: Optional[str] = Header(None, alias="X-Ferix-Session"), search: Optional[str] = None, segment: Optional[str] = None):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.customers.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        orders = [_merchant_order(db, r, merchant["id"]) for r in _merchant_orders(db, merchant["id"])]
        orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                  and o.get("fulfillment") != "cancelled"]
        people: dict[str, dict] = {}
        for order in orders:
            person = people.setdefault(order["customer"]["id"], {**order["customer"], "orders": 0, "spent": 0.0, "lastOrderAt": None})
            person["orders"] += 1
            person["spent"] = round(person["spent"] + order["total"], 2)
            person["lastOrderAt"] = order["placedAt"]
        rows = []
        for person in people.values():
            person["averageOrder"] = round(person["spent"] / max(1, person["orders"]), 2)
            person["segment"] = "vip" if person["spent"] > 600 else ("returning" if person["orders"] > 1 else "new")
            rows.append(person)
        rows.sort(key=lambda p: -p["spent"])
        segments: dict[str, int] = {"all": len(rows)}
        for person in rows:
            segments[person["segment"]] = segments.get(person["segment"], 0) + 1
        filtered = rows
        if search:
            q = search.lower()
            filtered = [p for p in filtered if q in p["name"].lower() or q in p["email"].lower()]
        if segment and segment != "all":
            filtered = [p for p in filtered if p["segment"] == segment]
        return {"customers": filtered, "total": len(filtered), "segments": segments,
                "lifetime": round(sum(p["spent"] for p in rows), 2)}


@router.get("/customer")
def customer(session: Optional[str] = Header(None, alias="X-Ferix-Session"), id: str = Query(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.customers.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        orders = [_merchant_order(db, r, merchant["id"]) for r in _merchant_orders(db, merchant["id"])]
        orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES
                  and o.get("fulfillment") != "cancelled"]
        mine = [o for o in orders if o["customer"]["id"] == id]
        if not mine:
            raise HTTPException(404, "Customer not found")
        spent = round(sum(o["total"] for o in mine), 2)
        person = {**mine[0]["customer"], "orders": len(mine), "spent": spent,
                  "averageOrder": round(spent / len(mine), 2),
                  "segment": "vip" if spent > 600 else ("returning" if len(mine) > 1 else "new"),
                  "lastOrderAt": mine[0]["placedAt"]}
        return {"customer": person, "orders": mine, "address": mine[0]["address"]}


# ── Analytics ──────────────────────────────────────────────────────────────

@router.get("/analytics")
def analytics(session: Optional[str] = Header(None, alias="X-Ferix-Session"), days: int = 30):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.analytics.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        owned = _own_products(db, merchant["id"])
        orders = [_merchant_order(db, r, merchant["id"]) for r in _merchant_orders(db, merchant["id"])]
        paid_orders = [o for o in orders if o.get("payment") in PAID_PAYMENT_STATES and o.get("fulfillment") != "cancelled"]
        series = _money_series(db, merchant["id"], max(7, min(90, days)))
        today = now().date()
        window = [o for o in paid_orders if (today - _date(o["placedAt"])).days < days]

        by_category: dict[str, float] = {}
        top: dict[str, dict] = {}
        for order in window:
            for item in order["items"]:
                product = next((p for p in owned if p["id"] == item["productId"]), None)
                category = (product or {}).get("category", "other")
                by_category[category] = round(by_category.get(category, 0) + item["price"] * item["qty"], 2)
                row = top.setdefault(item["productId"], {"id": item["productId"], "slug": (product or {}).get("slug", ""),
                                                         "title": item["title"], "sold30d": 0, "views30d": None,
                                                         "price": item["price"], "revenue": 0.0})
                row["sold30d"] += item["qty"]
                row["revenue"] = round(row["revenue"] + item["price"] * item["qty"], 2)

        buyers = {o["customer"]["id"] for o in window}
        repeat = sum(1 for person in buyers if sum(1 for o in window if o["customer"]["id"] == person) > 1)
        revenue_total = round(sum(o["total"] for o in paid_orders), 2)
        return {
            "merchant": _merchant_card(db, merchant),
            "series": series,
            "summary": {
                "revenueTotal": revenue_total,
                "revenueToday": round(sum(o["total"] for o in paid_orders if _date(o["placedAt"]) == today), 2),
                "revenue7d": round(sum(o["total"] for o in paid_orders if (today - _date(o["placedAt"])).days < 7), 2),
                "revenue30d": round(sum(o["total"] for o in window), 2),
                "ordersTotal": len(paid_orders), "orders30d": len(window),
                "commission30d": round(sum(o["commission"] for o in window), 2),
                "averageOrder": round(revenue_total / len(paid_orders), 2) if paid_orders else 0.0,
            },
            "byChannel": {"marketplace": round(sum(o["total"] for o in window), 2)},
            "topProducts": [
                {**row, "conversion": None}
                for row in sorted(top.values(), key=lambda r: -r["revenue"])[:8]
            ],
            "byCategory": [
                {"category": key, "name": CATEGORY_LABELS.get(key, key.title()), "revenue": value}
                for key, value in sorted(by_category.items(), key=lambda kv: -kv[1])
            ],
            "customers": {"buyers": len(buyers), "repeat": repeat,
                          "repeatRate": round((repeat / len(buyers) * 100) if buyers else 0, 1)},
        }


# ── Audience: followers and marketplace reviews ────────────────────────────

@router.get("/followers")
def follower_activity(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Show real follower totals and anonymous follow activity; never expose shopper identities."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.analytics.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        today = now().date()
        activity = merchant.get("followerActivity") if isinstance(merchant.get("followerActivity"), dict) else {}
        series = []
        for offset in range(89, -1, -1):
            day_key = (today - timedelta(days=offset)).isoformat()
            raw = activity.get(day_key) if isinstance(activity, dict) else {}
            raw = raw if isinstance(raw, dict) else {}
            try:
                follows = max(0, int(raw.get("follow", 0)))
            except (TypeError, ValueError):
                follows = 0
            try:
                unfollows = max(0, int(raw.get("unfollow", 0)))
            except (TypeError, ValueError):
                unfollows = 0
            values = {"follows": follows, "unfollows": unfollows}
            series.append({**values, "date": day_key, "net": values["follows"] - values["unfollows"]})

        cutoff30 = (today - timedelta(days=29)).isoformat()
        follows30 = sum(item["follows"] for item in series if item["date"] >= cutoff30)
        unfollows30 = sum(item["unfollows"] for item in series if item["date"] >= cutoff30)
        recent_events = merchant.get("recentFollowerActivity") if isinstance(merchant.get("recentFollowerActivity"), list) else []
        recent_events = [event for event in recent_events if isinstance(event, dict) and event.get("action") in {"follow", "unfollow"}][-15:][::-1]
        return {
            "followers": merchant_follower_count(db, merchant["id"]),
            "follows30d": follows30, "unfollows30d": unfollows30,
            "net30d": follows30 - unfollows30, "series": series,
            "trackingStartedAt": merchant.get("followerTrackingStartedAt"),
            "recent": [{"action": event["action"], "at": event.get("at", "")} for event in recent_events],
        }


@router.get("/reviews")
def seller_reviews(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Return actual reviews for this seller's products without exposing shopper PII."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.customers.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        owned = _own_products(db, merchant["id"])
        product_by_id = {str(product["id"]): product for product in owned}
        if not product_by_id:
            return {"summary": {"rating": None, "reviewCount": 0, "ratingBreakdown": {}}, "items": []}
        rows = db.scalars(select(Review).where(Review.product_id.in_(list(product_by_id)))).all()
        items = []
        ratings: list[int] = []
        breakdown = {str(star): 0 for star in range(1, 6)}
        for row in rows:
            data = dict(row.data or {})
            try:
                rating = int(data.get("rating"))
            except (TypeError, ValueError):
                continue
            if rating < 1 or rating > 5:
                continue
            ratings.append(rating)
            breakdown[str(rating)] += 1
            product = product_by_id.get(row.product_id) or {}
            items.append({
                "id": row.id, "productId": row.product_id,
                "productTitle": product.get("title", "Product"),
                "productSlug": product.get("slug", ""),
                "rating": rating,
                "title": str(data.get("title") or ""),
                "body": str(data.get("body") or data.get("comment") or ""),
                "createdAt": str(data.get("createdAt") or data.get("date") or ""),
                "verifiedPurchase": bool(data.get("verifiedPurchase", data.get("verified", False))),
            })
        items.sort(key=lambda item: item["createdAt"], reverse=True)
        summary = {
            "rating": round(sum(ratings) / len(ratings), 1) if ratings else None,
            "reviewCount": len(ratings), "ratingBreakdown": breakdown,
        }
        return {"summary": summary, "items": items[:100]}


# ── Payouts ────────────────────────────────────────────────────────────────

@router.get("/payouts")
def payouts(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.payouts.view")
        merchant = _merchant_or_404(db, staff.subject_id)
        commission_pct = merchant.get("commissionPct", 10)
        stored = db.scalars(select(Payout).where(Payout.merchant_id == merchant["id"])).all()
        rows = [{"id": p.id, "period": p.period, "orders": p.orders, "gross": p.gross,
                 "commission": p.commission, "net": p.net, "status": p.status,
                 "date": p.date, "method": p.method} for p in stored]
        paid = round(sum(r["net"] for r in rows if r["status"] == "paid"), 2)
        pending = round(sum(r["net"] for r in rows if r["status"] != "paid"), 2)
        return {
            "payouts": rows, "balance": round(paid + pending, 2), "pending": pending,
            "paidToDate": paid, "commissionPct": commission_pct,
            "cadence": _merchant_settings(db, merchant)["payoutCadence"], "method": None,
            "available": bool(rows),
        }


# ── Settings ───────────────────────────────────────────────────────────────

@router.get("/settings")
def settings(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        history = db.scalars(select(MerchantProfileRequest).where(MerchantProfileRequest.merchant_id == merchant["id"])
                             .order_by(MerchantProfileRequest.submitted_at.desc()).limit(25)).all()
        latest = history[0] if history else None
        return {"settings": _merchant_settings(db, merchant), "profile": _merchant_profile(merchant),
                "profileRequest": _profile_request_json(latest),
                "profileHistory": [_profile_request_json(request) for request in history],
                "merchant": _merchant_card(db, merchant),
                "email": staff.email, "plan": merchant.get("plan", "Starter"),
                "templates": TEMPLATES, "domain": merchant.get("domain", "")}


@router.patch("/settings")
def update_settings(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: SettingsIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        updated = dict(merchant)
        stored = dict(updated.get("settings") or {})
        brand = dict(updated.get("brand") or {})
        if payload.customDomain is not None:
            updated["customDomain"] = payload.customDomain or None
        if payload.marketplaceEnabled is not None:
            updated["marketplaceEnabled"] = payload.marketplaceEnabled
        if payload.accent is not None:
            brand["accent"] = payload.accent
        if payload.template is not None:
            brand["template"] = payload.template
        for field in ("lowStockAt", "autoFulfil", "orderEmails", "payoutCadence"):
            value = getattr(payload, field)
            if value is not None:
                stored[field] = value
        updated["brand"] = brand
        updated["settings"] = stored
        put_row(db, "merchant", merchant["slug"], updated)
        audit(db, "merchant", staff.email, "settings.update", merchant["slug"], "Store settings saved")
        db.commit()
        return {"settings": _merchant_settings(db, updated)}


@router.post("/profile/request")
def submit_profile_request(
    session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    payload: ProfileRequestIn = Body(...),
):
    """Submit a full seller profile snapshot for admin review; it is not live yet."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        profile = {key: (value.strip() if isinstance(value, str) else value)
                   for key, value in payload.model_dump().items()}
        if len(profile["name"]) < 2:
            raise HTTPException(422, "Store name must be at least two characters")
        if profile["businessEmail"] and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", profile["businessEmail"]):
            raise HTTPException(422, "Enter a valid business contact email")
        if profile["website"]:
            parsed = urlparse(profile["website"])
            if parsed.scheme != "https" or not parsed.netloc:
                raise HTTPException(422, "Website links must start with https://")
        logo = profile["logo"]
        if len(logo) > 2048:
            raise HTTPException(422, "Logo image links must be 2048 characters or fewer")
        if logo:
            parsed_logo = urlparse(logo)
            if parsed_logo.scheme:
                if parsed_logo.scheme != "https" or not parsed_logo.netloc:
                    raise HTTPException(422, "Logo images must use https:// or a Ferixas media path")
            elif not logo.startswith("/") or logo.startswith("//"):
                raise HTTPException(422, "Logo images must use https:// or a Ferixas media path")
        pending = db.scalars(select(MerchantProfileRequest).where(
            MerchantProfileRequest.merchant_id == merchant["id"],
            MerchantProfileRequest.status == "pending_review",
        )).all()
        for previous in pending:
            previous.status = "superseded"
            previous.note = "Replaced by a newer seller submission."
        request = MerchantProfileRequest(
            id=new_id("mpr"), merchant_id=merchant["id"], profile=profile,
            status="pending_review", note="", submitted_by=staff.email, submitted_at=now(),
        )
        db.add(request)
        audit(db, "merchant", staff.email, "merchant.profile.submit", merchant["slug"], "Profile submitted for review")
        db.commit()
        return {"request": _profile_request_json(request)}


# ── Media library ──────────────────────────────────────────────────────────

@router.get("/media")
def media(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        sync_pending_media(db)
        from core import media_for
        return {"assets": media_for(db, "merchant", staff.subject_id),
                "storage": storage_info()["provider"], "storageInfo": storage_info()}


@router.post("/media")
def add_media(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: MediaIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        if payload.kind not in {"image", "video"}:
            raise HTTPException(422, "Media kind must be image or video")
        if not is_safe_media_url(payload.url, allow_empty=False):
            raise HTTPException(422, "Media URL must be a local path or HTTPS URL")
        asset = MediaAsset(id=new_id("med"), owner_type="merchant", owner_id=staff.subject_id,
                           kind=payload.kind, url=payload.url, alt=payload.alt, folder=payload.folder,
                           public_id=payload.publicId, width=payload.width, height=payload.height)
        db.add(asset)
        audit(db, "merchant", staff.email, "media.add", payload.folder, payload.url[:120])
        db.commit()
        from core import media_json
        return {"asset": media_json(asset)}


@router.post("/media/upload")
async def upload_media(
    request: Request,
    session: Optional[str] = Query(None),
    x_session: Optional[str] = Header(None, alias="X-Ferix-Session"),
    file: UploadFile = File(...),
    kind: str = Form("image"),
    alt: str = Form(""),
    folder: str = Form("store"),
):
    """Local-disk upload fallback for MVP deployments without Cloudinary."""
    with SessionLocal() as db:
        staff = require_staff(db, session or x_session, "merchant")
        # Product creation is granted by catalog permission. Requiring store-design
        # permission for its image upload made the Product form fail for staff roles
        # that can manage listings but cannot edit the storefront.
        required_permission = "merchant.products.manage" if folder.strip().lower() == "products" else "merchant.store.manage"
        require_permission(staff, required_permission)
        if kind not in {"image", "video"}:
            raise HTTPException(422, "Upload kind must be image or video")
        content = await file.read(20 * 1024 * 1024 + 1)
        if not content or len(content) > 20 * 1024 * 1024:
            raise HTTPException(400, "Upload must be between 1 byte and 20 MB")
        validate_media_upload(content, file.filename or "asset", kind)
        url, public_id, storage = upload_media_blob(content, file.filename or "asset", kind)
        if url.startswith("/"):
            url = f"{str(request.base_url).rstrip('/')}{url}"
        asset = MediaAsset(
            id=new_id("med"), owner_type="merchant", owner_id=staff.subject_id,
            kind=kind, url=url,
            public_id=public_id, alt=alt[:300], folder=folder[:80], bytes=len(content),
        )
        db.add(asset)
        audit(db, "merchant", staff.email, "media.upload", folder, public_id)
        db.commit()
        return {"asset": media_json(asset), "storage": storage, "storageInfo": storage_info(storage)}


@router.delete("/media")
def remove_media(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: dict = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        asset = db.get(MediaAsset, str(payload.get("id")))
        if not asset or asset.owner_id != staff.subject_id:
            raise HTTPException(404, "Media not found")
        cleanup = remove_media_blob(asset)
        db.delete(asset)
        db.commit()
        return {"removed": str(payload.get("id")), "cleanup": cleanup}


# ── Storefront document (Store Design lives behind this) ────────────────────

def _storefront_doc(db, merchant_id: str) -> ContentDocument:
    doc = db.get(ContentDocument, f"doc_store_{merchant_id}")
    if doc:
        return doc
    merchant = find_merchant(db, merchant_id) or {}
    doc = ContentDocument(
        id=f"doc_store_{merchant_id}", owner_type="merchant", owner_id=merchant_id,
        document_type="storefront", title=f"{merchant.get('name', 'Store')} storefront",
        status="draft",
        data={
            "theme": (merchant.get("brand") or {}),
            "navigation": [{"label": "Shop", "href": "/products"}, {"label": "About", "href": "/about"}],
            "sections": [
                {"id": "st_hero", "type": "hero_banner", "title": merchant.get("name", "Your store"),
                 "subtitle": merchant.get("tagline", ""), "position": 1, "visible": True},
                {"id": "st_featured", "type": "product_carousel", "title": "Featured", "position": 2, "visible": True},
            ],
            "pages": [{"slug": "about", "title": "About", "body": merchant.get("about", "")}],
        },
    )
    db.add(doc)
    db.flush()
    return doc


def _doc_json(doc: ContentDocument) -> dict:
    return {"id": doc.id, "ownerType": doc.owner_type, "ownerId": doc.owner_id,
            "documentType": doc.document_type, "title": doc.title, "status": doc.status,
            "data": doc.data, "updatedAt": iso(doc.updated_at), "updatedBy": doc.updated_by,
            "designEngine": "coming_soon"}


@router.get("/storefront")
def storefront(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        if os.getenv("FERIXAS_STUDIO_ENABLED", "0") != "1":
            return {"document": None, "designEngine": "coming_soon",
                    "message": "Studio — Coming Soon. Marketplace products are managed under Products; independent website design is not available yet."}
        doc = _storefront_doc(db, staff.subject_id)
        db.commit()
        return {"document": _doc_json(doc), "designEngine": "enabled"}


@router.patch("/storefront")
def update_storefront(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: StorefrontIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        if os.getenv("FERIXAS_STUDIO_ENABLED", "0") != "1":
            raise HTTPException(503, "Studio is coming soon; no storefront changes were applied.")
        doc = _storefront_doc(db, staff.subject_id)
        data = dict(doc.data or {})
        for field in ("sections", "theme", "navigation", "pages"):
            value = getattr(payload, field)
            if value is not None:
                data[field] = value
        doc.data = data
        if payload.status:
            doc.status = payload.status
        doc.updated_at = now()
        doc.updated_by = staff.email
        db.add(ContentVersion(id=new_id("ver"), document_id=doc.id,
                              version=len(db.scalars(select(ContentVersion).where(ContentVersion.document_id == doc.id)).all()) + 1,
                              status=doc.status, data=data, note="Storefront saved", created_by=staff.email))
        audit(db, "merchant", staff.email, "storefront.save", doc.id, doc.status)
        db.commit()
        return {"document": _doc_json(doc)}


@router.post("/storefront/publish")
def publish_storefront(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.store.manage")
        if os.getenv("FERIXAS_STUDIO_ENABLED", "0") != "1":
            raise HTTPException(503, "Studio is coming soon; no storefront changes were applied.")
        doc = _storefront_doc(db, staff.subject_id)
        doc.status = "published"
        doc.updated_at = now()
        doc.updated_by = staff.email
        db.add(ContentVersion(id=new_id("ver"), document_id=doc.id,
                              version=len(db.scalars(select(ContentVersion).where(ContentVersion.document_id == doc.id)).all()) + 1,
                              status="published", data=doc.data, note="Storefront published", created_by=staff.email))
        audit(db, "merchant", staff.email, "storefront.publish", doc.id, "Published")
        db.commit()
        return {"document": _doc_json(doc)}


# ── Merchant promotions ────────────────────────────────────────────────────

@router.get("/promotions")
def promotions(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.promotions.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        rows = db.scalars(select(FlashSale).where(FlashSale.owner_id == merchant["id"])).all()
        sales = []
        for sale in rows:
            items = db.scalars(select(FlashSaleItem).where(FlashSaleItem.sale_id == sale.id)).all()
            sales.append({
                "id": sale.id, "name": sale.name, "headline": sale.headline,
                "bannerUrl": sale.banner_url, "startsAt": iso(sale.starts_at), "endsAt": iso(sale.ends_at),
                "status": sale.status, "ownerType": sale.owner_type, "ownerId": sale.owner_id,
                "items": [{"id": i.id, "productId": i.product_id, "salePrice": i.sale_price,
                           "quantityLimit": i.quantity_limit, "soldQuantity": i.sold_quantity,
                           "title": (find_product(db, i.product_id) or {}).get("title", i.product_id)} for i in items],
            })
        return {"sales": sales, "products": [{"id": p["id"], "title": p["title"], "price": p["price"], "slug": p["slug"]} for p in _own_products(db, merchant["id"])]}


@router.post("/promotions")
def create_promotion(session: Optional[str] = Header(None, alias="X-Ferix-Session"), payload: PromotionIn = Body(...)):
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.promotions.manage")
        merchant = _merchant_or_404(db, staff.subject_id)
        if not payload.name:
            raise HTTPException(400, "A promotion needs a name")
        status = payload.status or "draft"
        if status not in {"draft", "scheduled", "live"}:
            raise HTTPException(422, "Promotion status must be draft, scheduled, or live")
        sale = FlashSale(
            id=new_id("sale"), name=payload.name, headline=payload.headline or "",
            # No banner means no banner. A generated placeholder made an empty
            # campaign look designed.
            banner_url=payload.bannerUrl or "",
            starts_at=now(), ends_at=now() + timedelta(days=7),
            status=status, owner_type="merchant", owner_id=merchant["id"],
        )
        db.add(sale)
        for item in payload.items or []:
            product = find_product(db, str(item.get("productId") or ""))
            if not product or not seller_promotion_product_available(db, product, merchant["id"]):
                raise HTTPException(409, "Promotions may include only your approved, marketplace-enabled products")
            try:
                sale_price = float(item.get("salePrice", 0))
                quantity_limit = int(item.get("quantityLimit", 0))
            except (TypeError, ValueError):
                raise HTTPException(422, "Promotion price and quantity must be valid")
            if sale_price <= 0 or sale_price >= float(product.get("price") or 0):
                raise HTTPException(422, "Sale price must be positive and below the current product price")
            if quantity_limit < 1 or quantity_limit > int(product.get("stock") or 0):
                raise HTTPException(422, "Promotion quantity must be within current stock")
            db.add(FlashSaleItem(id=new_id("fsi"), sale_id=sale.id, product_id=product["id"],
                                 merchant_id=merchant["id"], sale_price=sale_price,
                                 quantity_limit=quantity_limit))
        audit(db, "merchant", staff.email, "promotion.create", sale.name, merchant["slug"])
        db.commit()
        return {"sale": {"id": sale.id, "name": sale.name, "status": sale.status}}

@router.post("/auth/refresh")
def auth_refresh(session: Optional[str] = Header(None, alias="X-Ferix-Session")):
    """Silently rotate the seller session. Nothing is extended: the new token carries
    the original expiry, so the session still ends seven days after signing in."""
    from core import refresh_staff_session

    with SessionLocal() as db:
        result = refresh_staff_session(db, session, "merchant")
        if not result:
            raise HTTPException(401, "That session has ended. Please sign in again.")
        return {"token": result["token"], "expiresAt": iso(result["expiresAt"]),
                "role": result["staff"].role, "permissions": result["staff"].permissions}

# ── Submitting a product for review ────────────────────────────────────────
# Nothing a seller publishes goes live on its own. A product carries its review
# state and the trail behind it, and only an operator decision puts it on sale.


class ProductRefIn(BaseModel):
    id: str
    note: Optional[str] = None


@router.post("/product/submit")
def product_submit(session: Optional[str] = Header(None, alias="X-Ferix-Session"),
                   payload: ProductRefIn = Body(...)):
    """Send a seller's product to the platform for review."""
    with SessionLocal() as db:
        staff = require_staff(db, session, "merchant")
        require_permission(staff, "merchant.products.manage")

        product = next((p for p in all_products(db) if p.get("id") == payload.id), None)
        if not product:
            raise HTTPException(404, "That product is not in your catalogue")
        if product.get("merchantId") != staff.subject_id:
            raise HTTPException(403, "That product belongs to another store")

        product["reviewStatus"] = "in_review"
        product["reviewNote"] = payload.note or ""
        product["submittedBy"] = staff.email
        product["submittedAt"] = now().isoformat()
        put_row(db, "product", product["slug"], product)
        audit(db, "merchant", staff.email, "product.submit", product["slug"], "in_review")
        db.commit()
        return {"product": {"id": product["id"], "reviewStatus": product["reviewStatus"],
                            "submittedAt": product["submittedAt"]}}
