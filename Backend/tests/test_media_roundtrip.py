"""A banner saved as an asset reference must reach the shop as a URL.

Each half of the media change can pass on its own - the resolver unit-tested, the
section endpoint saving fine - while the two together still hand a shopper the
literal string "asset:med_x". This drives the round trip: save through the same
endpoint the console uses, then read the shopper's homepage.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-roundtrip-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ.setdefault("FERIXAS_TEST_STAFF_PASSWORD", "TestOnly-Password-123!")

from fastapi.testclient import TestClient  # noqa: E402

from app import app  # noqa: E402
from core import Base, MediaAsset, SessionLocal, engine  # noqa: E402
from tests.fixtures import create_test_records  # noqa: E402
from tests.test_support import reset_test_database  # noqa: E402

PASSWORD = os.environ["FERIXAS_TEST_STAFF_PASSWORD"]
CDN = "https://cdn.example.test/banner.jpg"


class MediaRoundTripTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        reset_test_database()
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            create_test_records(db)
            db.add(MediaAsset(id="med_banner", owner_type="platform", owner_id="platform",
                              kind="image", url=CDN))
            db.commit()
        cls.client = TestClient(app)
        login = cls.client.post("/admin/login", json={"email": "admin@ferixas.test", "password": PASSWORD})
        assert login.status_code == 200, login.text
        cls.headers = {"X-Ferix-Session": login.json()["token"]}
        cls.client.post("/admin/seed", headers=cls.headers)

    def test_a_reference_saved_by_the_console_is_served_as_a_url(self):
        current = self.client.get("/admin/cms/document",
                                  params={"id": "doc_marketplace_home"},
                                  headers=self.headers)
        self.assertEqual(current.status_code, 200, current.text)

        section = {
            "id": "sec_roundtrip", "type": "promo_strip", "position": 0, "visible": True,
            "message": "Round trip", "image": "asset:med_banner",
        }
        saved = self.client.patch("/admin/cms/page", headers=self.headers, json={
            "id": "doc_marketplace_home", "sections": [section],
        })
        self.assertEqual(saved.status_code, 200, saved.text)

        payload = self.client.get("/catalog/home").json()
        sections = (payload.get("content") or {}).get("sections") or []
        served = next((s for s in sections if s.get("id") == "sec_roundtrip"), None)
        self.assertIsNotNone(served, "the saved section did not reach the shop")
        self.assertEqual(served.get("image"), CDN,
                         "the shop received the stored reference instead of a URL")


if __name__ == "__main__":
    unittest.main()
