"""The platform seed: an explicit action, idempotent, and never a side effect.

A fresh installation needs its pages and a composed homepage. That used to happen
inside a GET, so simply opening the CMS wrote to the database. It is now a POST
an operator triggers, and running it twice must change nothing.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-seed-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ.setdefault("FERIXAS_TEST_STAFF_PASSWORD", "TestOnly-Password-123!")

from fastapi.testclient import TestClient  # noqa: E402

from app import app  # noqa: E402
from core import Base, ContentDocument, SessionLocal, engine  # noqa: E402
from tests.fixtures import create_test_records  # noqa: E402
from tests.test_support import reset_test_database  # noqa: E402

PASSWORD = os.environ["FERIXAS_TEST_STAFF_PASSWORD"]


class SeedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        reset_test_database()
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            create_test_records(db)
        cls.client = TestClient(app)
        login = cls.client.post("/admin/login", json={"email": "admin@ferixas.test", "password": PASSWORD})
        assert login.status_code == 200, login.text
        cls.headers = {"X-Ferix-Session": login.json()["token"]}

    def test_reading_the_cms_does_not_create_anything(self):
        with SessionLocal() as db:
            before = db.query(ContentDocument).count()
        response = self.client.get("/admin/cms/pages", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        with SessionLocal() as db:
            self.assertEqual(db.query(ContentDocument).count(), before,
                             "listing pages must not create any")

    def test_seed_creates_the_pages_and_a_composed_homepage(self):
        first = self.client.post("/admin/seed", headers=self.headers)
        self.assertEqual(first.status_code, 200, first.text)
        # The fixtures already create some documents, so assert the total rather
        # than a count that depends on test setup.
        payload = first.json()
        self.assertEqual(payload["created"] + payload["existing"], 12)

        with SessionLocal() as db:
            home = db.get(ContentDocument, "doc_marketplace_home")
            self.assertIsNotNone(home)
            sections = (home.data or {}).get("sections") or []
            self.assertGreaterEqual(len(sections), 3, "the homepage must arrive composed")
            types = {s.get("type") for s in sections}
            self.assertIn("hero_banner", types)

    def test_seed_is_idempotent(self):
        second = self.client.post("/admin/seed", headers=self.headers)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(second.json()["created"], 0)
        self.assertEqual(second.json()["existing"], 12)

    def test_seed_does_not_overwrite_an_edited_homepage(self):
        with SessionLocal() as db:
            home = db.get(ContentDocument, "doc_marketplace_home")
            data = dict(home.data)
            data["sections"] = [{"id": "custom", "type": "promo_strip", "position": 0,
                                 "visible": True, "message": "Operator wrote this"}]
            home.data = data
            db.commit()

        self.client.post("/admin/seed", headers=self.headers)

        with SessionLocal() as db:
            sections = db.get(ContentDocument, "doc_marketplace_home").data["sections"]
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0]["message"], "Operator wrote this")


if __name__ == "__main__":
    unittest.main()
