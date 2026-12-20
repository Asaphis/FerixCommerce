"""Marketplace product review and publication lifecycle contract tests.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import json
import os
import tempfile
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import patch


def _recent(days: int = 3) -> str:
    """A timestamp relative to now.

    These fixtures used a fixed calendar date, so any window-based assertion
    (revenue30d) started failing the moment that date aged past the window.
    The age of an order is a property of the test, not of today's date.
    """
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-lifecycle-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ["FERIXAS_TEST_STAFF_PASSWORD"] = "TestOnly-Password-123!"

from fastapi.testclient import TestClient  # noqa: E402
from app import app  # noqa: E402
from core import (ContentDocument, ContentVersion, MerchantProfileRequest, Order, SessionLocal,
                  Review, SessionToken, User, drop_row, find_merchant, hash_password, put_row)  # noqa: E402
from test_support import reset_test_database  # noqa: E402
from fixtures import create_test_records  # noqa: E402


class ProductLifecycleTest(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        self.client.__enter__()
        create_test_records()
        admin = self.client.post("/admin/login", json={"email": "admin@ferixas.test", "password": "TestOnly-Password-123!"})
        self.assertEqual(admin.status_code, 200, admin.text)
        self.admin = admin.json()["token"]
        merchant = self.client.post("/merchant/login", json={"email": "owner@abc-electronics.ferixas.com", "password": "TestOnly-Password-123!"})
        self.assertEqual(merchant.status_code, 200, merchant.text)
        self.merchant = merchant.json()["token"]

    def tearDown(self):
        self.client.__exit__(None, None, None)

    def test_admin_catalog_product_fields_round_trip(self):
        catalog = self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin})
        self.assertEqual(catalog.status_code, 200, catalog.text)
        brands = self.client.get("/admin/cms/brands", headers={"X-Ferix-Session": self.admin}).json()["brands"]
        brand = next(row for row in brands if row.get("visible"))
        suffix = uuid.uuid4().hex[:8]
        created = self.client.post("/admin/catalog/product", headers={"X-Ferix-Session": self.admin}, json={
            "title": f"Admin contract {suffix}", "category": catalog.json()["categories"][0],
            "brand": brand["slug"], "description": "Persist every editor field.",
            "bullets": ["One", "Two"], "price": 42.5, "compareAt": 58.0,
            "stock": 12, "lowStockAt": 3, "sku": f"ADMIN-{suffix}", "status": "draft",
            "featured": True, "store": True, "marketplace": True,
            "images": ["https://images.example.test/admin-contract.jpg"],
            "collections": [], "tags": ["roundtrip", "admin"],
            "variants": [{"name": "Colour", "values": ["Black", "Blue"]}],
            "seoTitle": "Admin contract SEO", "seoDescription": "Persisted SEO description.",
            "shipping_amount": 4.25, "estimated_delivery_days": 5,
            "package_weight": 1.2, "package_dimensions": "20 x 15 x 10 cm",
            "shipping_origin": "Lagos, NG",
        })
        self.assertEqual(created.status_code, 200, created.text)
        product_id = created.json()["product"]["id"]
        listed = self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin}).json()
        product = next(row for row in listed["products"] if row["id"] == product_id)
        self.assertEqual(product["brand"], brand["slug"])
        self.assertEqual(product["brandName"], brand["name"])
        self.assertEqual(product["description"], "Persist every editor field.")
        self.assertEqual(product["sku"], f"ADMIN-{suffix}")
        self.assertEqual(product["bullets"], ["One", "Two"])
        self.assertEqual(product["variants"][0]["values"], ["Black", "Blue"])
        self.assertEqual(product["lowStockAt"], 3)
        self.assertEqual(product["shipping_amount"], 4.25)
        self.assertEqual(product["estimated_delivery_days"], 5)
        self.assertEqual(product["package_weight"], 1.2)
        self.assertEqual(product["package_dimensions"], "20 x 15 x 10 cm")
        self.assertEqual(product["shipping_origin"], "Lagos, NG")
        updated = self.client.patch("/admin/catalog/product", headers={"X-Ferix-Session": self.admin}, json={
            "id": product_id, "description": "Updated without losing the rest.",
            "compareAt": None, "brand": "", "lowStockAt": 2,
            "seoTitle": "Updated SEO", "shipping_amount": None,
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        listed_after = self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin}).json()
        saved = next(row for row in listed_after["products"] if row["id"] == product_id)
        self.assertEqual(saved["description"], "Updated without losing the rest.")
        self.assertIsNone(saved["compareAt"])
        self.assertEqual(saved["brand"], "")
        self.assertEqual(saved["lowStockAt"], 2)
        self.assertEqual(saved["seoTitle"], "Updated SEO")
        self.assertIsNone(saved["shipping_amount"])

    def test_catalogue_section_choices_mark_unavailable_page_as_unavailable(self):
        with SessionLocal() as db:
            document = db.get(ContentDocument, "doc_marketplace_home")
            self.assertIsNotNone(document)
            document.status = "draft"
            db.commit()

        response = self.client.get("/admin/product/sections", headers={"X-Ferix-Session": self.admin})
        self.assertEqual(response.status_code, 200, response.text)
        home_sections = [row for row in response.json()["available"] if row["documentId"] == "doc_marketplace_home"]
        self.assertTrue(home_sections)
        self.assertTrue(all(row["status"] == "unavailable" for row in home_sections))

    def test_admin_team_role_updates_preserve_permissions_and_block_self_lockout(self):
        created = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "name": "Role Contract", "email": "role-contract@example.test",
            "role": "content", "password": "A-long-test-password-123!",
        })
        self.assertEqual(created.status_code, 200, created.text)
        member = created.json()["staff"]
        updated = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "id": member["id"], "name": member["name"], "role": "ops",
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["staff"]["role"], "ops")
        roles = self.client.get("/admin/staff", headers={"X-Ferix-Session": self.admin}).json()["roles"]
        expected = next(role["permissions"] for role in roles if role["role"] == "ops")
        self.assertEqual(updated.json()["staff"]["permissions"], expected)
        custom = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "id": member["id"], "role": "ops", "permissions": ["orders.view", "payouts.view"],
        })
        self.assertEqual(custom.status_code, 200, custom.text)
        self.assertEqual(custom.json()["staff"]["permissions"], ["orders.view", "payouts.view"])
        escalation = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "id": member["id"], "role": "content", "permissions": ["*"],
        })
        self.assertEqual(escalation.status_code, 403, escalation.text)
        duplicate = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "name": "Duplicate", "email": "ROLE-CONTRACT@example.test",
            "role": "ops", "password": "A-long-test-password-123!",
        })
        self.assertEqual(duplicate.status_code, 409, duplicate.text)
        team = self.client.get("/admin/staff", headers={"X-Ferix-Session": self.admin}).json()["staff"]
        self_id = next(row["id"] for row in team if row["email"] == "admin@ferixas.test")
        self_edit = self.client.post("/admin/staff", headers={"X-Ferix-Session": self.admin}, json={
            "id": self_id, "role": "content",
        })
        self.assertEqual(self_edit.status_code, 400, self_edit.text)

    def test_a_listing_without_a_photo_is_rejected(self):
        # A product with no image cannot be reviewed or published. The service
        # used to substitute placeholder images, which made an empty submission
        # look complete in the review queue.
        options = self.client.get("/merchant/product/options",
                                  headers={"X-Ferix-Session": self.merchant}).json()
        base = {
            "title": f"No photo {uuid.uuid4().hex[:8]}",
            "category": options["categories"][0]["slug"],
            "price": 20, "stock": 1, "marketplace": True,
        }
        rejected = self.client.post("/merchant/product",
                                    headers={"X-Ferix-Session": self.merchant}, json=base)
        self.assertEqual(rejected.status_code, 422, rejected.text)
        self.assertIn("image", rejected.json()["detail"].lower())

        accepted = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            **base, "images": ["https://cdn.test/photo.jpg"],
        })
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(accepted.json()["product"]["images"], ["https://cdn.test/photo.jpg"])

    def test_uploaded_seller_product_reaches_library_review_and_assigned_section(self):
        options = self.client.get("/merchant/product/options", headers={"X-Ferix-Session": self.merchant})
        self.assertEqual(options.status_code, 200, options.text)
        category = options.json()["categories"][0]["slug"]
        self.assertTrue(options.json()["sections"], "test fixture CMS must expose product sections to sellers")
        self.assertNotIn(
            "sec_explore_grid",
            {row["value"].rsplit("__", 1)[-1] for row in options.json()["sections"]},
            "the Explore all-products feed is not a curated placement target",
        )
        section = next(
            row for row in options.json()["sections"]
            if row["documentType"] == "marketplace_explore" and row["name"] == "Trending"
        )
        section_value = section["value"]

        # The API checks the file signature and runs without relying on browser MIME hints.
        valid_png = b"\x89PNG\r\n\x1a\n" + b"test-image-payload"
        with patch.dict(os.environ, {"CLOUDINARY_URL": ""}):
            uploaded = self.client.post(
                "/merchant/media/upload",
                params={"session": self.merchant},
                data={"kind": "image", "folder": "products", "alt": "Flow test product"},
                files={"file": ("flow-test.png", valid_png, "image/png")},
            )
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        image_url = uploaded.json()["asset"]["url"]

        created = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": f"Upload flow {uuid.uuid4().hex[:8]}",
            "category": category,
            "price": 25,
            "stock": 3,
            "store": False,
            "marketplace": True,
            "images": [image_url],
            "section_tags": [section_value],
        })
        self.assertEqual(created.status_code, 200, created.text)
        product = created.json()["product"]
        self.assertEqual(product["status"], "pending_review")
        self.assertEqual(product["images"], [image_url])

        library = self.client.get("/merchant/products", headers={"X-Ferix-Session": self.merchant})
        self.assertEqual(library.status_code, 200, library.text)
        self.assertIn(product["id"], {row["id"] for row in library.json()["items"]})
        detail = self.client.get("/merchant/product", headers={"X-Ferix-Session": self.merchant}, params={"id": product["id"]})
        self.assertEqual(detail.status_code, 200, detail.text)

        queue = self.client.get("/admin/review/queue", headers={"X-Ferix-Session": self.admin})
        self.assertEqual(queue.status_code, 200, queue.text)
        self.assertIn(product["id"], {row["id"] for row in queue.json()["items"]})
        approved = self.client.post("/admin/review/decision", headers={"X-Ferix-Session": self.admin}, json={
            "id": product["id"], "decision": "approve",
        })
        self.assertEqual(approved.status_code, 200, approved.text)
        section_data = self.client.get(
            "/admin/product/sections", headers={"X-Ferix-Session": self.admin}, params={"slug": product["slug"]},
        )
        self.assertEqual(section_data.status_code, 200, section_data.text)
        self.assertIn(section_value, {
            f"{row['documentId']}__{row['sectionId']}" for row in section_data.json()["placements"]
        })
        document_id, section_id = section_value.split("__", 1)
        self.assertEqual(document_id, "doc_marketplace_explore")
        public_page = self.client.get("/catalog/page", params={"id": document_id})
        self.assertEqual(public_page.status_code, 200, public_page.text)
        self.assertIn(product["id"], {
            row["id"] for row in public_page.json()["placements"].get(section_id, [])
        })

    def test_a_removed_section_leaves_the_page_and_its_placements_behind(self):
        options = self.client.get("/merchant/product/options", headers={"X-Ferix-Session": self.merchant}).json()
        section = next(
            row for row in options["sections"]
            if row["documentType"] == "marketplace_home" and row["sectionType"] == "product_carousel"
        )
        document_id, section_id = section["value"].split("__", 1)

        created = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": f"Section removal {uuid.uuid4().hex[:8]}",
            "images": ["https://cdn.test/listing.jpg"],
            "category": options["categories"][0]["slug"],
            "price": 15,
            "stock": 2,
            "store": False,
            "marketplace": True,
            "section_tags": [section["value"]],
        })
        self.assertEqual(created.status_code, 200, created.text)
        product_id = created.json()["product"]["id"]
        approved = self.client.post("/admin/review/decision", headers={"X-Ferix-Session": self.admin}, json={
            "id": product_id, "decision": "approve",
        })
        self.assertEqual(approved.status_code, 200, approved.text)

        before = self.client.get("/catalog/page", params={"id": document_id}).json()
        self.assertIn(product_id, {row["id"] for row in before["placements"].get(section_id, [])})
        stored = before["sections"]
        removed_row = next(row for row in stored if row["id"] == section_id)

        # Take the section off the page: the live storefront has nothing to draw there.
        remaining = [row for row in stored if row["id"] != section_id]
        saved = self.client.patch("/admin/cms/page", headers={"X-Ferix-Session": self.admin}, json={
            "id": document_id, "sections": remaining,
        })
        self.assertEqual(saved.status_code, 200, saved.text)
        after = self.client.get("/catalog/page", params={"id": document_id}).json()
        self.assertNotIn(section_id, {row["id"] for row in after["sections"]})
        self.assertEqual(after["placements"].get(section_id, []), [])

        # Putting a section with the same id back must not bring products nobody assigned to it.
        readded = self.client.patch("/admin/cms/page", headers={"X-Ferix-Session": self.admin}, json={
            "id": document_id, "sections": remaining + [removed_row],
        })
        self.assertEqual(readded.status_code, 200, readded.text)
        final = self.client.get("/catalog/page", params={"id": document_id}).json()
        self.assertEqual(final["placements"].get(section_id, []), [])

    def test_submission_stays_private_until_admin_approval(self):
        other_login = self.client.post("/merchant/login", json={"email": "owner@aurasound.ferixas.com", "password": "TestOnly-Password-123!"})
        self.assertEqual(other_login.status_code, 200, other_login.text)
        other_token = other_login.json()["token"]
        first_items = self.client.get("/merchant/products", headers={"X-Ferix-Session": self.merchant}).json()["items"]
        other_items = self.client.get("/merchant/products", headers={"X-Ferix-Session": other_token}).json()["items"]
        self.assertFalse({item["id"] for item in first_items} & {item["id"] for item in other_items})
        options = self.client.get("/merchant/product/options", headers={"X-Ferix-Session": self.merchant})
        self.assertEqual(options.status_code, 200, options.text)
        categories = options.json()["categories"]
        self.assertTrue(categories)
        category = categories[0]["slug"]
        collections = options.json()["collections"]

        created = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": "Lifecycle Contract Product",
            "images": ["https://cdn.test/listing.jpg"],
            "category": category,
            "price": 12.5,
            "stock": 4,
            "status": "approved",  # Seller-supplied status must be ignored.
            "store": True,
            "marketplace": True,
            "shipping_amount": 3.25,
            "estimated_delivery_days": 3,
            "package_weight": 1.2,
            "package_dimensions": "20 x 15 x 10 cm",
            "shipping_origin": "Test City",
            "description": "A durable, lightweight lifecycle test product.",
            "sku": "SELLER-TEST-001",
            "lowStockAt": 2,
            "bullets": ["Durable", "Lightweight"],
            "tags": ["test", "lifecycle"],
            "variants": [{"name": "Color", "values": ["Black", "Blue"]}],
            "seoTitle": "Lifecycle Test Listing",
            "seoDescription": "Listing field round-trip test.",
            "collections": [collections[0]["slug"]] if collections else [],
        })
        self.assertEqual(created.status_code, 200, created.text)
        product = created.json()["product"]
        self.assertEqual(product["status"], "pending_review")
        self.assertEqual(product["reviewStatus"], "in_review")
        # The seller asked for this product on their own website as well. That intent
        # is recorded on the same record; the marketplace submission is unchanged and
        # still has to pass Admin review before anything is public.
        self.assertTrue(product["channels"]["store"])
        self.assertTrue(product["channels"]["marketplace"])
        self.assertEqual(product["sku"], "SELLER-TEST-001")
        self.assertEqual(product["bullets"], ["Durable", "Lightweight"])
        self.assertEqual(product["variants"][0]["values"], ["Black", "Blue"])
        self.assertEqual(product["package_weight"], 1.2)
        self.assertEqual(product["collections"], [collections[0]["slug"]] if collections else [])
        query_session_detail = self.client.get("/merchant/product", params={"slug": product["slug"], "session": self.merchant})
        self.assertEqual(query_session_detail.status_code, 200, query_session_detail.text)
        self.assertEqual(query_session_detail.json()["product"]["id"], product["id"])
        id_session_detail = self.client.get("/merchant/product", params={"id": product["id"], "session": self.merchant})
        self.assertEqual(id_session_detail.status_code, 200, id_session_detail.text)
        self.assertEqual(self.client.get("/catalog/product", params={"slug": product["slug"]}).status_code, 404)

        merchant_products = self.client.get("/merchant/products", headers={"X-Ferix-Session": self.merchant})
        self.assertEqual(merchant_products.status_code, 200, merchant_products.text)
        owned_matches = [item for item in merchant_products.json()["items"] if item["id"] == product["id"]]
        self.assertEqual(len(owned_matches), 1)
        self.assertEqual(owned_matches[0]["status"], "pending_review")

        platform_catalog = self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin}, params={"owner": "official"})
        self.assertEqual(platform_catalog.status_code, 200, platform_catalog.text)
        self.assertNotIn(product["id"], {item["id"] for item in platform_catalog.json()["products"]})
        self.assertEqual(self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin}, params={"owner": "seller"}).status_code, 400)
        self.assertEqual(self.client.get("/admin/catalog/products", headers={"X-Ferix-Session": self.admin}, params={"owner": "all"}).status_code, 400)
        generic_update = self.client.patch("/admin/catalog/product", headers={"X-Ferix-Session": self.admin}, json={"id": product["id"], "status": "approved"})
        self.assertEqual(generic_update.status_code, 403, generic_update.text)
        legacy_approval = self.client.patch("/admin/catalog/products/approve", headers={"X-Ferix-Session": self.admin}, json={"id": product["id"]})
        self.assertEqual(legacy_approval.status_code, 410, legacy_approval.text)

        queue = self.client.get("/admin/review/queue", headers={"X-Ferix-Session": self.admin})
        self.assertEqual(queue.status_code, 200, queue.text)
        queued = next(item for item in queue.json()["items"] if item["id"] == product["id"])
        self.assertEqual(queued["shipping_amount"], 3.25)
        self.assertEqual(queued["package_dimensions"], "20 x 15 x 10 cm")
        self.assertEqual(queued["shipping_origin"], "Test City")
        self.assertEqual(queued["description"], "A durable, lightweight lifecycle test product.")
        self.assertEqual(queued["variants"][0]["name"], "Color")
        self.assertEqual(queued["collections"], product["collections"])
        self.assertEqual(queued["reviewStatus"], "in_review")

        changes = self.client.post("/admin/review/decision", headers={"X-Ferix-Session": self.admin}, json={
            "id": product["id"], "decision": "changes", "note": "Please clarify shipping details."
        })
        self.assertEqual(changes.status_code, 200, changes.text)
        changes_state = self.client.get("/admin/review/queue", headers={"X-Ferix-Session": self.admin}).json()
        changed = next(item for item in changes_state["items"] if item["id"] == product["id"])
        self.assertEqual(changed["reviewStatus"], "changes_requested")
        self.assertEqual(changed["reviewNote"], "Please clarify shipping details.")

        resubmitted = self.client.patch("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "id": product["id"], "title": "Lifecycle Contract Product Revised", "category": category,
            "images": ["https://cdn.test/listing.jpg"],
            "price": 12.5, "stock": 4, "marketplace": True, "store": False,
        })
        self.assertEqual(resubmitted.status_code, 200, resubmitted.text)
        self.assertEqual(resubmitted.json()["product"]["reviewStatus"], "in_review")
        approved = self.client.post("/admin/review/decision", headers={"X-Ferix-Session": self.admin}, json={
            "id": product["id"], "decision": "approve"
        })
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(approved.json()["product"]["reviewStatus"], "approved")
        public = self.client.get("/catalog/product", params={"slug": product["slug"]})
        self.assertEqual(public.status_code, 200, public.text)
        self.assertNotIn("status", public.json()["product"])
        self.assertEqual(public.json()["product"]["stockStatus"], "in_stock")

        shopper = self.client.post("/auth/register", json={
            "name": "Checkout Test Shopper", "email": f"checkout-{uuid.uuid4().hex[:8]}@example.com",
            "password": "Shopper-Test-Password-123!",
        })
        self.assertEqual(shopper.status_code, 200, shopper.text)
        shopper_session = shopper.json()["token"]
        cart_id = "lifecycle-checkout-cart"
        added = self.client.post("/cart/items", headers={"X-Ferix-Session": shopper_session, "X-Ferix-Cart": cart_id}, json={
            "productId": product["id"], "qty": 1, "cartId": cart_id,
        })
        self.assertEqual(added.status_code, 200, added.text)
        with SessionLocal() as db:
            before = len(db.query(Order).all())
        placed = self.client.post("/checkout/place", headers={"X-Ferix-Session": shopper_session, "X-Ferix-Cart": cart_id}, json={
            "email": "checkout-test@example.com", "cartId": cart_id,
            "line1": "1 Example Road", "city": "Test City", "country": "Testland",
        })
        self.assertEqual(placed.status_code, 503, placed.text)
        with SessionLocal() as db:
            self.assertEqual(len(db.query(Order).all()), before)
        inventory = self.client.get("/merchant/product", headers={"X-Ferix-Session": self.merchant},
                                    params={"slug": product["slug"]})
        self.assertEqual(inventory.status_code, 200, inventory.text)
        self.assertEqual(inventory.json()["stock"], 4)

    def test_seller_product_history_includes_review_and_inventory_events(self):
        created = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": "Lifecycle Timeline Product", "category": "electronics", "price": 18.5,
            "images": ["https://cdn.test/listing.jpg"],
            "stock": 7, "marketplace": True,
        })
        self.assertEqual(created.status_code, 200, created.text)
        product = created.json()["product"]

        edited = self.client.patch("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "id": product["id"], "title": "Lifecycle Timeline Product Updated", "category": "electronics",
            "images": ["https://cdn.test/listing.jpg"],
            "price": 19.5, "marketplace": True,
        })
        self.assertEqual(edited.status_code, 200, edited.text)
        decision = self.client.post("/admin/review/decision", headers={"X-Ferix-Session": self.admin}, json={
            "id": product["id"], "decision": "changes", "note": "Add the product's maker details.",
        })
        self.assertEqual(decision.status_code, 200, decision.text)
        adjusted = self.client.post("/merchant/inventory/adjust", headers={"X-Ferix-Session": self.merchant}, json={
            "id": product["id"], "delta": -2, "reason": "Damaged unit",
        })
        self.assertEqual(adjusted.status_code, 200, adjusted.text)

        detail = self.client.get("/merchant/product", headers={"X-Ferix-Session": self.merchant}, params={"id": product["id"]})
        self.assertEqual(detail.status_code, 200, detail.text)
        events = detail.json()["history"]
        labels = [event["label"] for event in events]
        self.assertIn("Submitted for review", labels)
        self.assertIn("Listing updated and sent for review", labels)
        self.assertIn("Changes requested", labels)
        stock_event = next(event for event in events if event["label"] == "Stock adjusted")
        self.assertIn("-2 units", stock_event["detail"])
        self.assertEqual(stock_event["actor"], "Seller")
        review_event = next(event for event in events if event["label"] == "Changes requested")
        self.assertEqual(review_event["detail"], "Add the product's maker details.")
        self.assertEqual(review_event["actor"], "Admin")
        self.assertNotIn("owner@", str(events))

        private = self.client.get("/merchant/product", headers={"X-Ferix-Session": self.merchant}, params={"id": "unknown-product-id"})
        self.assertEqual(private.status_code, 404)

    def test_seller_cannot_create_listing_with_unmanaged_category(self):
        response = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": "Invalid Taxonomy Product", "category": "seller-invented", "price": 10,
            "images": ["https://cdn.test/listing.jpg"],
            "stock": 1, "marketplace": True,
        })
        self.assertEqual(response.status_code, 400, response.text)
        missing = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": "Missing Department Product", "price": 10, "stock": 1, "marketplace": True,
            "images": ["https://cdn.test/listing.jpg"],
        })
        self.assertEqual(missing.status_code, 400, missing.text)
        created = self.client.post("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "title": "Stable Seller Slug", "slug": "crafted-slug", "category": "electronics",
            "images": ["https://cdn.test/listing.jpg"],
            "price": 10, "stock": 1, "marketplace": True,
        })
        self.assertEqual(created.status_code, 200, created.text)
        product = created.json()["product"]
        self.assertEqual(product["slug"], "stable-seller-slug")
        updated = self.client.patch("/merchant/product", headers={"X-Ferix-Session": self.merchant}, json={
            "id": product["id"], "slug": "attempted-renamed-slug", "title": "Renamed stable listing",
            "images": ["https://cdn.test/listing.jpg"],
            "category": "electronics", "price": 10, "stock": 1, "marketplace": True,
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["product"]["slug"], "stable-seller-slug")

    def test_seller_profile_requires_review_and_private_contact_stays_private(self):
        with SessionLocal() as db:
            original = dict(find_merchant(db, "abc-electronics"))
        try:
            public_before = self.client.get("/catalog/store", params={"slug": "abc-electronics"}).json()
            proposed = {
                "name": original["name"], "tagline": "Seller-submitted tagline",
                "about": "Seller-submitted description", "location": "Accra, Ghana",
                "logo": "https://cdn.example.test/seller-logo.png",
                "businessName": "ABC Electronics Ltd", "businessEmail": "contact@example.com",
                "businessPhone": "+233200000000", "addressLine1": "123 Private Street",
                "addressLine2": "Unit 4", "city": "Accra", "region": "Greater Accra",
                "postalCode": "GA-100", "country": "Ghana", "website": "https://seller.example",
                "showBusinessEmail": False, "showPhone": True,
            }
            submitted = self.client.post("/merchant/profile/request", headers={"X-Ferix-Session": self.merchant}, json=proposed)
            self.assertEqual(submitted.status_code, 200, submitted.text)
            request_id = submitted.json()["request"]["id"]
            during_review = self.client.get("/catalog/store", params={"slug": "abc-electronics"}).json()
            self.assertEqual(during_review["store"]["name"], public_before["store"]["name"])
            self.assertEqual(during_review["store"].get("logo"), public_before["store"].get("logo"))
            self.assertNotIn("website", during_review["store"])
            queue = self.client.get("/admin/merchant/profile-requests", headers={"X-Ferix-Session": self.admin})
            self.assertEqual(queue.status_code, 200, queue.text)
            queued = next(item for item in queue.json()["items"] if item["request"]["id"] == request_id)
            self.assertEqual(queued["request"]["profile"]["logo"], proposed["logo"])

            direct_edit = self.client.patch("/admin/merchant", headers={"X-Ferix-Session": self.admin},
                                            json={"id": "abc-electronics", "name": "Admin Direct Edit"})
            self.assertEqual(direct_edit.status_code, 422, direct_edit.text)
            decision = self.client.post("/admin/merchant/profile-request/decision", headers={"X-Ferix-Session": self.admin},
                                        json={"id": request_id, "decision": "approve"})
            self.assertEqual(decision.status_code, 200, decision.text)
            after = self.client.get("/catalog/store", params={"slug": "abc-electronics"}).json()
            self.assertEqual(after["store"]["logo"], proposed["logo"])
            self.assertNotIn("website", after["store"])
            self.assertNotIn("businessEmail", after["store"])
            self.assertEqual(after["store"]["businessPhone"], proposed["businessPhone"])
            self.assertNotIn("123 Private Street", str(after))
        finally:
            with SessionLocal() as db:
                put_row(db, "merchant", original["slug"], original)
                for request in db.query(MerchantProfileRequest).filter_by(merchant_id=original["id"]).all():
                    db.delete(request)
                db.commit()

    def test_seller_audience_counts_real_follows_without_exposing_shopper_identity(self):
        suffix = uuid.uuid4().hex[:10]
        user_id = f"usr_audience_{suffix}"
        email = f"audience-{suffix}@example.com"
        original_merchant = None
        try:
            baseline = self.client.get("/merchant/followers", headers={"X-Ferix-Session": self.merchant})
            self.assertEqual(baseline.status_code, 200, baseline.text)
            with SessionLocal() as db:
                original_merchant = dict(find_merchant(db, "abc-electronics"))
                db.add(User(id=user_id, name="Private Shopper Name", email=email,
                            password_hash=hash_password("Isolated-Test-Password-123!"),
                            settings={"followed_sellers": []}))
                db.commit()
            login = self.client.post("/auth/login", json={"email": email, "password": "Isolated-Test-Password-123!"})
            self.assertEqual(login.status_code, 200, login.text)
            shopper_session = login.json()["token"]

            followed = self.client.post("/sellers/abc-electronics/follow", headers={"X-Ferix-Session": shopper_session})
            self.assertEqual(followed.status_code, 200, followed.text)
            audience = self.client.get("/merchant/followers", headers={"X-Ferix-Session": self.merchant})
            self.assertEqual(audience.status_code, 200, audience.text)
            self.assertEqual(audience.json()["followers"], baseline.json()["followers"] + 1)
            self.assertEqual(audience.json()["recent"][0]["action"], "follow")
            self.assertNotIn(user_id, json.dumps(audience.json()))
            self.assertNotIn(email, json.dumps(audience.json()))
            self.assertNotIn("Private Shopper Name", json.dumps(audience.json()))

            unfollowed = self.client.delete("/sellers/abc-electronics/follow", headers={"X-Ferix-Session": shopper_session})
            self.assertEqual(unfollowed.status_code, 200, unfollowed.text)
            after_unfollow = self.client.get("/merchant/followers", headers={"X-Ferix-Session": self.merchant})
            self.assertEqual(after_unfollow.json()["followers"], baseline.json()["followers"])
            self.assertEqual(after_unfollow.json()["recent"][0]["action"], "unfollow")
            self.assertEqual(after_unfollow.json()["net30d"], 0)
        finally:
            with SessionLocal() as db:
                if original_merchant:
                    put_row(db, "merchant", original_merchant["slug"], original_merchant)
                db.query(SessionToken).filter_by(user_id=user_id).delete(synchronize_session=False)
                db.query(User).filter_by(id=user_id).delete(synchronize_session=False)
                db.commit()

    def test_public_product_and_reviews_exclude_internal_metrics_and_shopper_pii(self):
        suffix = uuid.uuid4().hex[:10]
        slug = f"privacy-contract-{suffix}"
        user_id = f"usr_privacy_{suffix}"
        email = f"private-{suffix}@example.test"
        product_id = f"prod_privacy_{suffix}"
        review_id = f"rev_privacy_{suffix}"
        with SessionLocal() as db:
            merchant = dict(find_merchant(db, "abc-electronics"))
            product = {
                "id": product_id, "slug": slug, "title": "Privacy Contract Listing",
                "merchantId": merchant["id"], "merchantName": merchant["name"],
                "merchantSlug": merchant["slug"], "brandName": "Test Brand",
                "category": "electronics", "description": "Public description",
                "price": 29.0, "stock": 5, "lowStockAt": 2, "sku": "INTERNAL-SKU-42",
                "cost": 4.0, "commissionPct": 75, "sold30d": 9999, "views30d": 4567,
                "status": "approved", "reviewStatus": "approved", "reviewNote": "internal moderation",
                "owner_type": "seller", "channels": {"marketplace": True, "store": False},
                "variants": [{"name": "Color", "values": ["Blue"], "supplierCode": "PRIVATE-SUPPLIER"}],
                "images": [], "createdAt": "2026-10-01T00:00:00+00:00",
            }
            db.add(User(id=user_id, name="Private Review Shopper", email=email,
                        password_hash=hash_password("Isolated-Test-Password-123!"), settings={}))
            put_row(db, "product", slug, product)
            db.add(Review(id=review_id, user_id=user_id, product_id=product_id, data={
                "rating": 5, "title": "Great", "body": "Works well", "createdAt": "2026-10-10T00:00:00+00:00",
                "verifiedPurchase": True, "helpful": 2, "userId": user_id, "email": email,
                "phone": "+10000000000", "address": "Private address",
            }))
            db.commit()
        try:
            response = self.client.get("/catalog/product", params={"slug": slug})
            self.assertEqual(response.status_code, 200, response.text)
            payload = response.json()
            public_product = payload["product"]
            for private_field in ("sku", "cost", "stock", "sold30d", "views30d", "commissionPct",
                                  "status", "reviewStatus", "reviewNote", "owner_type", "channels"):
                self.assertNotIn(private_field, public_product)
            self.assertEqual(public_product["stockStatus"], "in_stock")
            self.assertEqual(public_product["rating"], 5.0)
            self.assertEqual(public_product["reviewCount"], 1)
            self.assertEqual(public_product["variants"], [{"name": "Color", "values": ["Blue"]}])
            self.assertEqual(len(payload["reviews"]), 1)
            review = payload["reviews"][0]
            self.assertEqual(review["author"], "Verified buyer")
            for private_field in ("userId", "email", "phone", "address", "user_id"):
                self.assertNotIn(private_field, review)
            self.assertNotIn(email, json.dumps(payload))
            self.assertNotIn("PRIVATE-SUPPLIER", json.dumps(payload))
            self.assertNotIn("INTERNAL-SKU-42", json.dumps(payload))
            self.assertNotIn("website", payload["merchant"])
            self.assertNotIn("customDomain", payload["merchant"])

            seller_page = self.client.get("/catalog/store", params={"slug": "abc-electronics"})
            self.assertEqual(seller_page.status_code, 200, seller_page.text)
            listed = next(item for item in seller_page.json()["products"] if item["id"] == product_id)
            self.assertNotIn("cost", listed)
            self.assertNotIn("sku", listed)
        finally:
            with SessionLocal() as db:
                db.query(Review).filter_by(id=review_id).delete(synchronize_session=False)
                db.query(User).filter_by(id=user_id).delete(synchronize_session=False)
                drop_row(db, "product", slug)
                db.commit()

    def test_orders_are_marketplace_only_and_financials_require_paid_states(self):
        suffix = uuid.uuid4().hex[:10]
        user_id = f"usr_orders_{suffix}"
        email = f"orders-{suffix}@example.com"
        order_ids = [f"ord_market_{suffix}", f"ord_store_{suffix}", f"ord_pending_{suffix}", f"ord_unknown_{suffix}"]
        baseline_orders = self.client.get("/admin/orders", headers={"X-Ferix-Session": self.admin}).json()["gmv"]
        baseline_payments = self.client.get("/admin/payments", headers={"X-Ferix-Session": self.admin}).json()["totals"]["gross"]
        baseline_overview = self.client.get("/admin/overview", headers={"X-Ferix-Session": self.admin}).json()["totals"]["gmv"]
        baseline_analytics = self.client.get("/admin/analytics", headers={"X-Ferix-Session": self.admin}).json()["totals"]["gmv"]
        baseline_payout_ids = {p["id"] for p in self.client.get("/admin/payouts", headers={"X-Ferix-Session": self.admin}).json()["payouts"]}
        with SessionLocal() as db:
            merchant = find_merchant(db, "abc-electronics")
            product = self.client.get("/merchant/products", headers={"X-Ferix-Session": self.merchant}).json()["items"][0]
            db.add(User(id=user_id, name="Marketplace Test Shopper", email=email,
                        password_hash=hash_password("Isolated-Test-Password-123!"), settings={}))
            shared_item = {"productId": product["id"], "merchantId": merchant["id"],
                           "title": "Order Isolation Listing", "price": 100.0, "qty": 1}
            for order_id, channel, payment, fulfillment, total in (
                (order_ids[0], "marketplace", "paid", "delivered", 100.0),
                (order_ids[1], "store", "paid", "delivered", 900.0),
                (order_ids[2], "marketplace", "pending", "processing", 500.0),
                (order_ids[3], None, "paid", "delivered", 700.0),
            ):
                order_data = {
                    "id": order_id, "number": order_id, "payment": payment,
                    "fulfillment": fulfillment, "placedAt": _recent(),
                    "subtotal": total, "shipping": 0, "tax": 0, "total": total,
                    "items": [{**shared_item, "price": total}], "address": {"country": "Testland"},
                }
                if channel is not None:
                    order_data["channel"] = channel
                db.add(Order(id=order_id, user_id=user_id, data=order_data))
            db.commit()
        try:
            login = self.client.post("/auth/login", json={"email": email, "password": "Isolated-Test-Password-123!"})
            self.assertEqual(login.status_code, 200, login.text)
            shopper = login.json()["token"]

            account = self.client.get("/account/orders", headers={"X-Ferix-Session": shopper})
            self.assertEqual(account.status_code, 200, account.text)
            self.assertEqual({o["id"] for o in account.json()["orders"]}, {order_ids[0], order_ids[2]})
            account_summary = self.client.get("/account", headers={"X-Ferix-Session": shopper}).json()
            self.assertEqual(account_summary["stats"]["spent"], 100.0)
            self.assertEqual(account_summary["stats"]["averageOrder"], 100.0)
            self.assertEqual(self.client.get("/account/orders/detail", headers={"X-Ferix-Session": shopper},
                                            params={"orderId": order_ids[1]}).status_code, 404)
            self.assertEqual(self.client.get("/account/orders/detail", headers={"X-Ferix-Session": shopper},
                                            params={"orderId": order_ids[3]}).status_code, 404)
            self.assertEqual(self.client.post("/account/orders/reorder", headers={"X-Ferix-Session": shopper},
                                              json={"orderId": order_ids[1]}).status_code, 404)

            seller_customers = self.client.get("/merchant/customers", headers={"X-Ferix-Session": self.merchant},
                                               params={"search": email})
            self.assertEqual(seller_customers.status_code, 200, seller_customers.text)
            self.assertEqual(seller_customers.json()["total"], 1)
            self.assertEqual(seller_customers.json()["customers"][0]["email"], email)
            self.assertEqual(seller_customers.json()["customers"][0]["orders"], 1)
            self.assertEqual(seller_customers.json()["customers"][0]["spent"], 100.0)
            inventory = self.client.get("/merchant/inventory", headers={"X-Ferix-Session": self.merchant})
            self.assertEqual(inventory.status_code, 200, inventory.text)
            inventory_product = next(row for row in inventory.json()["rows"] if row["id"] == product["id"])
            self.assertEqual(inventory_product["reserved"], 0)

            admin_orders = self.client.get("/admin/orders", headers={"X-Ferix-Session": self.admin})
            self.assertEqual(admin_orders.status_code, 200, admin_orders.text)
            rows = admin_orders.json()["orders"]
            self.assertEqual({o["id"] for o in rows if o["id"] in order_ids}, {order_ids[0], order_ids[2]})
            self.assertTrue(all(o["channel"] == "marketplace" for o in rows))
            self.assertEqual(admin_orders.json()["gmv"] - baseline_orders, 100.0)
            overview = self.client.get("/admin/overview", headers={"X-Ferix-Session": self.admin}).json()
            analytics = self.client.get("/admin/analytics", headers={"X-Ferix-Session": self.admin}).json()
            self.assertEqual(overview["totals"]["gmv"] - baseline_overview, 100.0)
            self.assertEqual(analytics["totals"]["gmv"] - baseline_analytics, 100.0)
            self.assertEqual(overview["channels"], {"marketplace": overview["totals"]["gmv"]})
            self.assertEqual(self.client.get("/admin/orders", headers={"X-Ferix-Session": self.admin},
                                             params={"channel": "store"}).status_code, 400)

            payments = self.client.get("/admin/payments", headers={"X-Ferix-Session": self.admin})
            self.assertEqual(payments.status_code, 200, payments.text)
            visible_transactions = {o["orderId"] for o in payments.json()["transactions"]}
            self.assertEqual(visible_transactions & set(order_ids), {order_ids[0]})
            self.assertEqual(payments.json()["totals"]["gross"] - baseline_payments, 100.0)
            self.assertNotIn("store", analytics["byChannel"])
            payout_list = self.client.get("/admin/payouts", headers={"X-Ferix-Session": self.admin})
            self.assertEqual(payout_list.status_code, 200, payout_list.text)
            self.assertEqual({p["id"] for p in payout_list.json()["payouts"]}, baseline_payout_ids)
            self.assertEqual(self.client.patch("/admin/payouts", headers={"X-Ferix-Session": self.admin},
                                               json={"id": f"pay_{suffix}", "status": "paid"}).status_code, 409)

            self.assertEqual(self.client.post("/admin/order/refund", headers={"X-Ferix-Session": self.admin},
                                              json={"id": order_ids[0]}).status_code, 409)
            self.assertEqual(self.client.post("/admin/order/cancel", headers={"X-Ferix-Session": self.admin},
                                              json={"id": order_ids[0]}).status_code, 409)
            self.assertEqual(self.client.post("/admin/order/cancel", headers={"X-Ferix-Session": self.admin},
                                              json={"id": order_ids[1]}).status_code, 404)
        finally:
            with SessionLocal() as db:
                db.query(Order).filter(Order.id.in_(order_ids)).delete(synchronize_session=False)
                db.query(SessionToken).filter_by(user_id=user_id).delete(synchronize_session=False)
                db.query(User).filter_by(id=user_id).delete(synchronize_session=False)
                db.commit()

    def test_admin_merchant_detail_uses_seller_lines_and_survives_malformed_order_json(self):
        suffix = uuid.uuid4().hex[:10]
        user_id = f"usr_detail_{suffix}"
        email = f"detail-{suffix}@example.com"
        mixed_id = f"ord_mixed_{suffix}"
        malformed_id = f"ord_bad_json_{suffix}"
        baseline = self.client.get("/admin/merchant", headers={"X-Ferix-Session": self.admin},
                                   params={"id": "abc-electronics"})
        self.assertEqual(baseline.status_code, 200, baseline.text)
        with SessionLocal() as db:
            merchant_a = find_merchant(db, "abc-electronics")
            merchant_b = find_merchant(db, "aurasound")
            product_a = self.client.get("/merchant/products", headers={"X-Ferix-Session": self.merchant}).json()["items"][0]
            db.add(User(id=user_id, name="Mixed Order Shopper", email=email,
                        password_hash=hash_password("Isolated-Test-Password-123!"), settings={}))
            db.add(Order(id=mixed_id, user_id=user_id, data={
                "id": mixed_id, "number": mixed_id, "channel": "marketplace", "payment": "paid",
                "fulfillment": "delivered", "placedAt": _recent(),
                "subtotal": 1000, "total": 1000, "items": [
                    {"productId": product_a["id"], "merchantId": merchant_a["id"], "title": "Seller A", "price": 100, "qty": 1},
                    {"productId": "product-other-seller", "merchantId": merchant_b["id"], "title": "Seller B", "price": 900, "qty": 1},
                ],
            }))
            db.add(Order(id=malformed_id, user_id=user_id, data={
                "id": malformed_id, "number": malformed_id, "channel": "marketplace", "payment": "pending",
                "fulfillment": "processing", "items": ["not-an-item", None],
            }))
            db.commit()
        try:
            detail = self.client.get("/admin/merchant", headers={"X-Ferix-Session": self.admin},
                                     params={"id": "abc-electronics"})
            self.assertEqual(detail.status_code, 200, detail.text)
            payload = detail.json()
            before = baseline.json()["summary"]
            after = payload["summary"]
            self.assertEqual(after["revenueTotal"] - before["revenueTotal"], 100)
            self.assertEqual(after["revenue30d"] - before["revenue30d"], 100)
            self.assertEqual(after["ordersTotal"] - before["ordersTotal"], 1)
            rate = float(payload["merchant"]["commissionPct"])
            self.assertAlmostEqual(after["commission30d"] - before["commission30d"], rate)
            row = next(order for order in payload["orders"] if order["id"] == mixed_id)
            self.assertEqual(row["sellerGross"], 100)
            self.assertAlmostEqual(row["sellerCommission"], rate)
            admin_orders = self.client.get("/admin/orders", headers={"X-Ferix-Session": self.admin})
            self.assertEqual(admin_orders.status_code, 200, admin_orders.text)
            malformed = next(order for order in admin_orders.json()["orders"] if order["id"] == malformed_id)
            self.assertEqual(malformed["items"], [])
            invalid_status = self.client.patch("/admin/merchant", headers={"X-Ferix-Session": self.admin},
                                               json={"id": "abc-electronics", "status": "inactive"})
            self.assertEqual(invalid_status.status_code, 422, invalid_status.text)
            direct_profile_edit = self.client.patch("/admin/merchant", headers={"X-Ferix-Session": self.admin}, json={
                "id": "abc-electronics", "name": "Must remain seller-owned", "location": "Must remain seller-owned",
            })
            self.assertEqual(direct_profile_edit.status_code, 422, direct_profile_edit.text)
            unchanged = self.client.get("/admin/merchant", headers={"X-Ferix-Session": self.admin},
                                        params={"id": "abc-electronics"}).json()
            self.assertEqual(unchanged["profile"]["name"], baseline.json()["profile"]["name"])
        finally:
            with SessionLocal() as db:
                db.query(Order).filter(Order.id.in_([mixed_id, malformed_id])).delete(synchronize_session=False)
                db.query(SessionToken).filter_by(user_id=user_id).delete(synchronize_session=False)
                db.query(User).filter_by(id=user_id).delete(synchronize_session=False)
                db.commit()

    def test_admin_seller_product_management_is_scoped_and_preserves_history(self):
        suffix = uuid.uuid4().hex[:10]
        with SessionLocal() as lookup_db:
            seller_id = find_merchant(lookup_db, "abc-electronics")["id"]
            other_seller_id = find_merchant(lookup_db, "aurasound")["id"]
        user_id = f"usr_manage_{suffix}"
        email = f"manage-{suffix}@example.com"
        product_specs = [
            (f"prod_manage_{suffix}", f"admin-managed-{suffix}", seller_id, "approved"),
            (f"prod_delete_{suffix}", f"admin-delete-{suffix}", seller_id, "approved"),
            (f"prod_pending_{suffix}", f"admin-pending-{suffix}", seller_id, "pending_review"),
            (f"prod_other_{suffix}", f"admin-other-{suffix}", other_seller_id, "approved"),
        ]
        order_id = f"ord_manage_{suffix}"
        with SessionLocal() as db:
            merchant = find_merchant(db, "abc-electronics")
            categories = __import__("core").categories(db)
            category = categories[0]["slug"]
            for product_id, slug, owner_id, status in product_specs:
                owner = find_merchant(db, owner_id)
                put_row(db, "product", slug, {
                    "id": product_id, "slug": slug, "title": f"Listing {product_id}",
                    "merchantId": owner_id, "merchantName": owner["name"], "merchantSlug": owner["slug"],
                    "origin": "seller", "owner_type": "seller", "category": category,
                    "description": "Initial description", "price": 25.0, "stock": 5,
                    "status": status, "channels": {"marketplace": True, "store": False},
                    "images": [], "collections": [], "tags": [], "featured": False,
                })
            db.add(User(id=user_id, name="Product Management Shopper", email=email,
                        password_hash=hash_password("Isolated-Test-Password-123!"), settings={}))
            db.add(Order(id=order_id, user_id=user_id, data={
                "id": order_id, "channel": "marketplace", "payment": "paid", "fulfillment": "delivered",
                "placedAt": _recent(), "items": [
                    {"productId": product_specs[0][0], "merchantId": seller_id, "price": 25, "qty": 1},
                ],
            }))
            db.commit()
        try:
            product_id, slug = product_specs[0][0], product_specs[0][1]
            scope_violation = self.client.patch("/admin/merchant/product", headers={"X-Ferix-Session": self.admin}, json={
                "merchantId": seller_id, "productId": product_specs[3][0], "title": "Cross-seller edit",
                "images": ["https://cdn.test/listing.jpg"],
            })
            self.assertEqual(scope_violation.status_code, 404, scope_violation.text)
            pending_edit = self.client.patch("/admin/merchant/product", headers={"X-Ferix-Session": self.admin}, json={
                "merchantId": seller_id, "productId": product_specs[2][0], "title": "Skip review",
                "images": ["https://cdn.test/listing.jpg"],
            })
            self.assertEqual(pending_edit.status_code, 409, pending_edit.text)
            updated = self.client.patch("/admin/merchant/product", headers={"X-Ferix-Session": self.admin}, json={
                "merchantId": seller_id, "productId": product_id, "title": "Admin corrected listing",
                "images": ["https://cdn.test/listing.jpg"],
                "description": "Corrected by Admin", "price": 31.5, "stock": 8,
                "category": category, "marketplace": False, "featured": True,
            })
            self.assertEqual(updated.status_code, 200, updated.text)
            self.assertFalse(updated.json()["product"]["channels"]["marketplace"])
            self.assertFalse(updated.json()["product"]["featured"])
            self.assertEqual(self.client.get("/catalog/product", params={"slug": slug}).status_code, 404)
            enabled = self.client.patch("/admin/merchant/product", headers={"X-Ferix-Session": self.admin}, json={
                "merchantId": seller_id, "productId": product_id, "marketplace": True, "featured": True,
            })
            self.assertEqual(enabled.status_code, 200, enabled.text)
            self.assertIn(product_id, {p["id"] for p in self.client.get("/catalog/home").json()["featured"]})

            removed = self.client.request("DELETE", "/admin/merchant/product", headers={"X-Ferix-Session": self.admin},
                                          json={"merchantId": seller_id, "productId": product_id})
            self.assertEqual(removed.status_code, 200, removed.text)
            self.assertTrue(removed.json()["archived"])
            self.assertEqual(self.client.get("/catalog/product", params={"slug": slug}).status_code, 404)
            restored = self.client.post("/admin/merchant/product/restore", headers={"X-Ferix-Session": self.admin},
                                        json={"merchantId": seller_id, "productId": product_id})
            self.assertEqual(restored.status_code, 200, restored.text)
            self.assertEqual(restored.json()["product"]["status"], "approved")
            self.assertTrue(restored.json()["product"]["channels"]["marketplace"])
            self.assertTrue(restored.json()["product"]["featured"])

            no_history_id, no_history_slug = product_specs[1][0], product_specs[1][1]
            permanent = self.client.request("DELETE", "/admin/merchant/product", headers={"X-Ferix-Session": self.admin},
                                            json={"merchantId": seller_id, "productId": no_history_id})
            self.assertEqual(permanent.status_code, 200, permanent.text)
            self.assertFalse(permanent.json()["archived"])
            self.assertEqual(self.client.get("/catalog/product", params={"slug": no_history_slug}).status_code, 404)
            detail = self.client.get("/admin/merchant", headers={"X-Ferix-Session": self.admin}, params={"id": seller_id})
            self.assertEqual(detail.status_code, 200, detail.text)
            self.assertIn(product_id, {product["id"] for product in detail.json()["catalog"]})
            self.assertNotIn(no_history_id, {product["id"] for product in detail.json()["catalog"]})
        finally:
            with SessionLocal() as db:
                db.query(Order).filter_by(id=order_id).delete(synchronize_session=False)
                db.query(SessionToken).filter_by(user_id=user_id).delete(synchronize_session=False)
                db.query(User).filter_by(id=user_id).delete(synchronize_session=False)
                for _, slug, _, _ in product_specs:
                    drop_row(db, "product", slug)
                db.commit()

    def test_cms_save_preserves_hidden_section_fields_and_updates_live_content(self):
        document_id = "cms-lossless-contract"
        with SessionLocal() as db:
            db.add(ContentDocument(
                id=document_id, owner_type="platform", owner_id="platform", document_type="test_page",
                title="Test page", status="published",
                data={"globalSettings": {"theme": "warm"}, "sections": [
                    {"id": "hero", "type": "hero_banner", "title": "Old title", "visible": True,
                     "heroConfig": {"scrim": 75, "align": "right"}, "customField": "keep-me"},
                    {"id": "products", "type": "product_carousel", "title": "Keep section", "visible": True},
                ]},
            ))
            db.commit()
        try:
            saved = self.client.patch("/admin/cms/document", headers={"X-Ferix-Session": self.admin}, json={
                "id": document_id, "data": {"sections": [
                    {"id": "hero", "title": "New title", "position": 1},
                    {"id": "products", "title": "Keep section", "position": 2},
                ]}, "note": "Contract save",
            })
            self.assertEqual(saved.status_code, 200, saved.text)
            draft = saved.json()["document"]["data"]
            self.assertEqual(draft["globalSettings"], {"theme": "warm"})
            self.assertEqual(draft["sections"][0]["title"], "New title")
            self.assertEqual(draft["sections"][0]["heroConfig"], {"scrim": 75, "align": "right"})
            self.assertEqual(draft["sections"][0]["customField"], "keep-me")
            self.assertEqual(len(draft["sections"]), 2)
            saved_again = self.client.patch("/admin/cms/document", headers={"X-Ferix-Session": self.admin}, json={
                "id": document_id, "data": {"sections": [
                    {"id": "hero", "visible": False}, {"id": "products", "title": "Keep section"},
                ]},
                "note": "Second contract save",
            })
            self.assertEqual(saved_again.status_code, 200, saved_again.text)
            latest = saved_again.json()["document"]["data"]
            self.assertEqual(latest["sections"][0]["title"], "New title")
            self.assertFalse(latest["sections"][0]["visible"])
            self.assertEqual(latest["sections"][0]["heroConfig"], {"scrim": 75, "align": "right"})
            self.assertEqual(len(latest["sections"]), 2)
            with SessionLocal() as db:
                live = db.get(ContentDocument, document_id)
                self.assertEqual(live.data["sections"][0]["title"], "New title")
                self.assertEqual(db.query(ContentVersion).filter_by(document_id=document_id, status="draft").count(), 0)
                self.assertEqual(db.query(ContentVersion).filter_by(document_id=document_id, status="published").count(), 2)
            with SessionLocal() as db:
                self.assertEqual(db.query(ContentVersion).filter_by(document_id=document_id, status="draft").count(), 0)
        finally:
            with SessionLocal() as db:
                db.query(ContentVersion).filter_by(document_id=document_id).delete()
                doc = db.get(ContentDocument, document_id)
                if doc:
                    db.delete(doc)
                db.commit()

    def test_cms_product_section_resolves_automatic_source(self):
        document_id = "cms-automatic-source-contract"
        with SessionLocal() as db:
            db.add(ContentDocument(
                id=document_id, owner_type="platform", owner_id="platform",
                document_type="test_automatic_source", title="Automatic source", status="published",
                data={"sections": [{
                    "id": "automatic-products", "type": "product_carousel",
                    "name": "Newest arrivals", "title": "Newest arrivals",
                    "source": "newest_arrivals", "limit": 2, "visible": True, "position": 1,
                }]},
            ))
            db.commit()
        try:
            response = self.client.get("/catalog/page", params={"type": "test_automatic_source"})
            self.assertEqual(response.status_code, 200, response.text)
            body = response.json()
            self.assertEqual(body["sections"][0]["source"], "newest_arrivals")
            self.assertLessEqual(len(body["placements"]["automatic-products"]), 2)
            self.assertTrue(body["placements"]["automatic-products"])
            seller_options = self.client.get(
                "/merchant/product/options", headers={"X-Ferix-Session": self.merchant}
            )
            self.assertEqual(seller_options.status_code, 200, seller_options.text)
            self.assertNotIn(
                "automatic-products",
                {row["value"].rsplit("__", 1)[-1] for row in seller_options.json()["sections"]},
            )
            admin_options = self.client.get(
                "/admin/product/sections", headers={"X-Ferix-Session": self.admin}
            )
            self.assertEqual(admin_options.status_code, 200, admin_options.text)
            self.assertNotIn("automatic-products", {row["sectionId"] for row in admin_options.json()["available"]})
            product = self.client.get(
                "/admin/catalog/products", headers={"X-Ferix-Session": self.admin}
            ).json()["products"][0]
            rejected = self.client.post("/admin/product/section", headers={"X-Ferix-Session": self.admin}, json={
                "productId": product["id"], "slug": product["slug"],
                "documentId": document_id, "sectionId": "automatic-products",
            })
            self.assertEqual(rejected.status_code, 400, rejected.text)
        finally:
            with SessionLocal() as db:
                db.query(ContentVersion).filter_by(document_id=document_id).delete()
                doc = db.get(ContentDocument, document_id)
                if doc:
                    db.delete(doc)
                db.commit()


if __name__ == "__main__":
    unittest.main()
