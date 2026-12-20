"""Content composed in the console must reach the shop.

This is the join that matters: a page document saved by an operator is what the
storefront actually renders. It is asserted end to end - seed the platform, then
read the shopper's homepage payload - because either half can look correct on its
own while the two disagree.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-storefront-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ.setdefault("FERIXAS_TEST_STAFF_PASSWORD", "TestOnly-Password-123!")

from fastapi.testclient import TestClient  # noqa: E402

from app import app  # noqa: E402
from core import Base, engine  # noqa: E402
from tests.fixtures import create_test_records  # noqa: E402
from tests.test_support import reset_test_database  # noqa: E402

PASSWORD = os.environ["FERIXAS_TEST_STAFF_PASSWORD"]


class CmsToStorefrontTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        reset_test_database()
        Base.metadata.create_all(engine)
        from core import SessionLocal
        with SessionLocal() as db:
            create_test_records(db)
        cls.client = TestClient(app)
        login = cls.client.post("/admin/login", json={"email": "admin@ferixas.test", "password": PASSWORD})
        assert login.status_code == 200, login.text
        cls.headers = {"X-Ferix-Session": login.json()["token"]}
        seed = cls.client.post("/admin/seed", headers=cls.headers)
        assert seed.status_code == 200, seed.text

    def test_the_seeded_homepage_is_what_the_shopper_receives(self):
        response = self.client.get("/catalog/home")
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()

        sections = (payload.get("content") or {}).get("sections") or []
        self.assertGreaterEqual(len(sections), 3, f"the homepage rendered {len(sections)} sections")

        # Fixture- and seed-independent: whatever is live in the document is what
        # the shopper must receive, in the same order.
        from core import ContentDocument, SessionLocal, visible_published_sections
        with SessionLocal() as db:
            live = visible_published_sections(db.get(ContentDocument, "doc_marketplace_home"))
        self.assertEqual([s.get("id") for s in live], [s.get("id") for s in sections],
                         "the shop served a different set of sections than the document holds")

    def test_the_shop_receives_the_taxonomy_its_tiles_render(self):
        # category_grid and brand_carousel draw from this. Empty lists render the
        # composed page with blank tiles, which looks like a broken design rather
        # than missing data.
        payload = self.client.get("/catalog/home").json()
        self.assertTrue(payload.get("categories"), "no categories reached the shop")
        self.assertTrue(payload.get("brands"), "no brands reached the shop")

    def test_section_types_sent_to_the_shop_are_ones_the_renderer_knows(self):
        payload = self.client.get("/catalog/home").json()
        sections = (payload.get("content") or {}).get("sections") or []
        known = {"hero_banner", "hero_slim", "promo_strip", "category_grid", "brand_carousel",
                 "product_carousel", "product_grid", "promo_slots", "featured_stores", "footer"}
        unknown = {s.get("type") for s in sections} - known
        self.assertEqual(set(), unknown, f"the shop received section types it cannot render: {unknown}")

    def test_hidden_sections_do_not_reach_the_shop(self):
        # The storefront's gate is the contract: an unpublished page must not
        # leak its sections to a shopper.
        from core import ContentDocument, SessionLocal
        with SessionLocal() as db:
            home = db.get(ContentDocument, "doc_marketplace_home")
            data = dict(home.data)
            data["sections"] = [dict(s) for s in data["sections"]]
            data["sections"][0]["visible"] = False
            home.data = data
            db.commit()
            hidden_title = data["sections"][0].get("title")

        payload = self.client.get("/catalog/home").json()
        sections = (payload.get("content") or {}).get("sections") or []
        self.assertNotIn(hidden_title, {s.get("title") for s in sections},
                         "a section marked hidden was still served to the shop")


if __name__ == "__main__":
    unittest.main()
