"""Regression tests for backend hardening: CMS read authorization, read-only
GET handlers, and Idempotency-Key replay with database-enforced single execution.

Run from Backend with: python -m unittest discover -s tests -v
"""
from __future__ import annotations

import os
import tempfile
import threading
import unittest
import uuid

_DB = tempfile.NamedTemporaryFile(prefix="ferixas-hardening-test-", suffix=".db", delete=False)
_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}"
os.environ["FERIXAS_ENV"] = "test"
os.environ["FERIXAS_TEST_STAFF_PASSWORD"] = "TestOnly-Password-123!"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import func, select  # noqa: E402

from app import app  # noqa: E402
from core import (ContentDocument, SessionLocal, StaffUser, User, hash_password,  # noqa: E402
                  permissions_for)
from test_support import reset_test_database  # noqa: E402
from fixtures import create_test_records  # noqa: E402


class BackendHardeningTest(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        self.client = TestClient(app)
        self.client.__enter__()
        create_test_records()
        admin = self.client.post("/admin/login", json={"email": "admin@ferixas.test", "password": "TestOnly-Password-123!"})
        self.assertEqual(admin.status_code, 200, admin.text)
        self.admin = admin.json()["token"]
        with SessionLocal() as db:
            db.add(StaffUser(
                id=f"stf_ops_{uuid.uuid4().hex[:8]}", subject_type="admin", subject_id="platform",
                name="Ops Operator", email="ops@ferixas.test",
                password_hash=hash_password("TestOnly-Password-123!"),
                role="ops", permissions=permissions_for("ops"),
            ))
            db.commit()
        ops = self.client.post("/admin/login", json={"email": "ops@ferixas.test", "password": "TestOnly-Password-123!"})
        self.assertEqual(ops.status_code, 200, ops.text)
        self.ops = ops.json()["token"]

    def tearDown(self):
        self.client.__exit__(None, None, None)

    # ── CMS read authorization ────────────────────────────────────────────

    def test_cms_document_reads_require_cms_permission(self):
        for path in ("/admin/cms/documents", "/admin/cms/pages"):
            allowed = self.client.get(path, headers={"X-Ferix-Session": self.admin})
            self.assertEqual(allowed.status_code, 200, f"{path}: {allowed.text}")
            denied = self.client.get(path, headers={"X-Ferix-Session": self.ops})
            self.assertEqual(denied.status_code, 403, f"{path}: {denied.text}")

    def test_cms_document_detail_requires_permission_and_404s_unknown_id(self):
        created = self.client.post("/admin/cms/page", headers={"X-Ferix-Session": self.admin},
                                   json={"title": "Hardening Test Page", "document_type": "marketplace_hardening"})
        self.assertEqual(created.status_code, 200, created.text)
        page_id = created.json()["page"]["id"]
        allowed = self.client.get("/admin/cms/document", headers={"X-Ferix-Session": self.admin},
                                  params={"id": page_id})
        self.assertEqual(allowed.status_code, 200, allowed.text)
        denied = self.client.get("/admin/cms/document", headers={"X-Ferix-Session": self.ops},
                                 params={"id": page_id})
        self.assertEqual(denied.status_code, 403, denied.text)
        missing = self.client.get("/admin/cms/document", headers={"X-Ferix-Session": self.admin},
                                  params={"id": "doc_does_not_exist"})
        self.assertEqual(missing.status_code, 404, missing.text)

    # ── GET handlers never write ──────────────────────────────────────────

    def test_cms_get_handlers_do_not_create_documents(self):
        with SessionLocal() as db:
            before = db.scalar(select(func.count(ContentDocument.id)))
        for path, params in (
            ("/admin/cms/documents", {}),
            ("/admin/cms/pages", {}),
            ("/admin/cms/document", {"id": "doc_invented_by_get"}),
        ):
            response = self.client.get(path, headers={"X-Ferix-Session": self.admin}, params=params)
            self.assertIn(response.status_code, (200, 404), response.text)
        with SessionLocal() as db:
            after = db.scalar(select(func.count(ContentDocument.id)))
            invented = db.get(ContentDocument, "doc_invented_by_get")
        self.assertEqual(after, before, "a GET handler created a document")
        self.assertIsNone(invented, "GET /admin/cms/document auto-created an unknown document")

    # ── Idempotency-Key replay ────────────────────────────────────────────

    def test_idempotency_key_replays_response_without_reexecuting(self):
        suffix = uuid.uuid4().hex[:8]
        payload = {"name": "Idem User", "email": f"idem-{suffix}@example.com", "password": "Password-123!"}
        key = f"register-{suffix}"
        first = self.client.post("/auth/register", json=payload, headers={"Idempotency-Key": key})
        self.assertEqual(first.status_code, 200, first.text)
        self.assertNotIn("Idempotent-Replayed", first.headers)
        replay = self.client.post("/auth/register", json=payload, headers={"Idempotency-Key": key})
        self.assertEqual(replay.status_code, 200, replay.text)
        self.assertEqual(replay.headers.get("Idempotent-Replayed"), "true")
        self.assertEqual(replay.json(), first.json())
        with SessionLocal() as db:
            count = db.scalar(select(func.count(User.id)).where(User.email == payload["email"]))
        self.assertEqual(count, 1, "the retried request executed twice")

    def test_idempotency_key_scoped_per_key_and_absent_header_unchanged(self):
        suffix = uuid.uuid4().hex[:8]
        payload = {"name": "Idem User", "email": f"idem-{suffix}@example.com", "password": "Password-123!"}
        self.client.post("/auth/register", json=payload, headers={"Idempotency-Key": f"a-{suffix}"})
        other_key = self.client.post("/auth/register", json=payload, headers={"Idempotency-Key": f"b-{suffix}"})
        self.assertEqual(other_key.status_code, 409, other_key.text)
        self.assertNotIn("Idempotent-Replayed", other_key.headers)
        cached_error = self.client.post("/auth/register", json=payload, headers={"Idempotency-Key": f"b-{suffix}"})
        self.assertEqual(cached_error.status_code, 409, cached_error.text)
        self.assertEqual(cached_error.headers.get("Idempotent-Replayed"), "true")
        no_header = self.client.post("/auth/register", json=payload)
        self.assertEqual(no_header.status_code, 409, no_header.text)
        self.assertNotIn("Idempotent-Replayed", no_header.headers)

    def test_concurrent_same_key_executes_exactly_once(self):
        suffix = uuid.uuid4().hex[:8]
        payload = {"name": "Race User", "email": f"race-{suffix}@example.com", "password": "Password-123!"}
        key = f"race-{suffix}"
        results = []
        barrier = threading.Barrier(2)

        def send():
            client = TestClient(app)
            barrier.wait()
            response = client.post("/auth/register", json=payload, headers={"Idempotency-Key": key})
            results.append(response)

        threads = [threading.Thread(target=send) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=30)
        self.assertEqual(len(results), 2, "both concurrent requests must complete")
        self.assertEqual(sorted(r.status_code for r in results), [200, 200],
                         [r.text for r in results])
        replays = sum(1 for r in results if r.headers.get("Idempotent-Replayed") == "true")
        self.assertEqual(replays, 1, "exactly one response should be a replay")
        with SessionLocal() as db:
            count = db.scalar(select(func.count(User.id)).where(User.email == payload["email"]))
        self.assertEqual(count, 1, "concurrent same-key requests created duplicate users")


if __name__ == "__main__":
    unittest.main()
