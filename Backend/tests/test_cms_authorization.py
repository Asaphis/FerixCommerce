"""CMS read endpoints: permissioned like their siblings, and unable to write.

Two defects are pinned here:
  * the two CMS reads accepted any staff session, including a role with no CMS
    permission at all (broken access control);
  * both reads wrote to the database - one seeded pages, the other created a
    document for any id it was given - so a GET could mutate content.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import unittest

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-cms-auth-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ.setdefault("FERIXAS_TEST_STAFF_PASSWORD", "TestOnly-Password-123!")

from fastapi.testclient import TestClient  # noqa: E402

from app import app  # noqa: E402
from core import (  # noqa: E402
    Base,
    ContentDocument,
    SessionLocal,
    StaffUser,
    engine,
    hash_password,
    new_id,
)
from tests.fixtures import create_test_records  # noqa: E402
from tests.test_support import reset_test_database  # noqa: E402

PASSWORD = os.environ["FERIXAS_TEST_STAFF_PASSWORD"]


class CmsAuthorizationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        reset_test_database()
        # The app creates the schema in its lifespan; seed only after it exists.
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            create_test_records(db)
            # "ops" runs fulfilment and support: it holds no CMS permission.
            db.add(StaffUser(id=new_id("stf"), subject_type="admin", subject_id="platform",
                             name="Ops", email="ops@ferixas.test",
                             password_hash=hash_password(PASSWORD), role="ops"))
            db.commit()
        cls.client = TestClient(app)

    def _session(self, email: str) -> str:
        response = self.client.post("/admin/login", json={"email": email, "password": PASSWORD})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["token"]

    def test_a_role_without_cms_permission_cannot_list_documents(self):
        headers = {"X-Ferix-Session": self._session("ops@ferixas.test")}
        response = self.client.get("/admin/cms/documents", headers=headers)
        self.assertEqual(response.status_code, 403, response.text)

    def test_a_role_without_cms_permission_cannot_read_a_document(self):
        headers = {"X-Ferix-Session": self._session("ops@ferixas.test")}
        response = self.client.get("/admin/cms/document", params={"id": "doc_marketplace_about"},
                                   headers=headers)
        self.assertEqual(response.status_code, 403, response.text)

    def test_reading_an_unknown_document_returns_404_and_creates_nothing(self):
        headers = {"X-Ferix-Session": self._session("admin@ferixas.test")}
        response = self.client.get("/admin/cms/document", params={"id": "doc_never_existed"},
                                   headers=headers)
        self.assertEqual(response.status_code, 404, response.text)
        with SessionLocal() as db:
            self.assertIsNone(db.get(ContentDocument, "doc_never_existed"))

    def test_listing_documents_does_not_insert_rows(self):
        headers = {"X-Ferix-Session": self._session("admin@ferixas.test")}
        with SessionLocal() as db:
            before = db.query(ContentDocument).count()
        response = self.client.get("/admin/cms/documents", headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        with SessionLocal() as db:
            self.assertEqual(db.query(ContentDocument).count(), before)


if __name__ == "__main__":
    unittest.main()
