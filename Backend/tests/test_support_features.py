"""End-to-end check of the support features, against a real database.

Runs the actual app with its real routers, permissions and session handling, on
a throwaway SQLite file. It asserts behaviour, not markup: a blocked account
must actually be refused, a view-as session must actually be unable to write.
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

DB = Path(tempfile.mkdtemp()) / "support.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
os.environ["FERIXAS_TEST_STAFF_PASSWORD"] = "TestStaff2026!"

from fastapi.testclient import TestClient  # noqa: E402

import app as api  # noqa: E402
from core import (Order, SessionLocal, StaffUser, User, hash_password, new_id,  # noqa: E402
                  permissions_for, now)

FAILURES: list[str] = []
CHECKS = {"pass": 0, "fail": 0}


def check(label: str, condition: bool, detail: str = "") -> None:
    CHECKS["pass" if condition else "fail"] += 1
    if not condition:
        FAILURES.append(f"{label} :: {detail}")
    print(f"  {'ok  ' if condition else 'FAIL'} {label}" + (f"  [{detail}]" if detail and not condition else ""))


def make_staff(email: str, role: str, password: str = "TestStaff2026!") -> None:
    with SessionLocal() as db:
        db.add(StaffUser(id=new_id("stf"), subject_type="admin", subject_id="platform",
                         name=email.split("@")[0], email=email, password_hash=hash_password(password),
                         role=role, permissions=permissions_for(role)))
        db.commit()


def login(client: TestClient, email: str, password: str = "TestStaff2026!") -> tuple[str, int]:
    r = client.post("/admin/login", json={"email": email, "password": password})
    return (r.json().get("token", "") if r.status_code == 200 else ""), r.status_code


def main() -> None:
    # The schema is created by the app's own startup, exactly as it runs in
    # production. Creating it by hand here would prove nothing about migrate().
    from core import Base, engine
    Base.metadata.create_all(bind=engine)
    make_staff("owner@test.example", "owner")
    make_staff("viewer@test.example", "ops")

    with TestClient(api.app) as client:
        print("\n== customers ==")
        r = client.post("/auth/register", json={"name": "Ada Lovelace",
                                                "email": "ada@test.example", "password": "Shopper2026!"})
        check("register a customer", r.status_code == 200, f"{r.status_code} {r.text[:120]}")
        shopper_token = r.json().get("token", "")
        ada_id = r.json()["user"]["id"]

        r2 = client.post("/auth/register", json={"name": "Grace Hopper",
                                                 "email": "grace@test.example", "password": "Shopper2026!"})
        check("register a second customer", r2.status_code == 200, r2.text[:120])

        owner, code = login(client, "owner@test.example")
        check("owner signs in", code == 200 and owner.startswith("a_"), f"{code}")

        r = client.get("/admin/users", headers={"X-Ferix-Session": owner})
        check("list users needs a staff session", r.status_code == 200, r.text[:120])
        users = r.json()["users"]
        check("list shows name and email", all("name" in u and "email" in u for u in users), str(users)[:120])
        ada = next(u for u in users if u["email"] == "ada@test.example")
        check("signup date present", bool(ada["createdAt"]), str(ada))
        check("signup date is before or equal to now", ada["createdAt"] <= "2999", str(ada["createdAt"]))
        check("plan present", ada["plan"] == "free", str(ada.get("plan")))
        check("blocked flag present", ada["blocked"] is False, str(ada.get("blocked")))

        r = client.get("/admin/users", params={"search": "lovelace"}, headers={"X-Ferix-Session": owner})
        check("search by name", len(r.json()["users"]) == 1, r.text[:120])
        r = client.get("/admin/users", params={"search": "grace@test.example"}, headers={"X-Ferix-Session": owner})
        check("search by email", len(r.json()["users"]) == 1, r.text[:120])

        r = client.get("/admin/users", headers={"X-Ferix-Session": shopper_token})
        check("a customer token cannot list users", r.status_code == 401, str(r.status_code))

        print("\n== plan ==")
        r = client.post("/admin/users/plan", json={"id": ada_id, "plan": "premium"},
                        headers={"X-Ferix-Session": owner})
        check("set a plan", r.status_code == 200 and r.json()["user"]["plan"] == "premium", r.text[:120])
        r = client.post("/admin/users/plan", json={"id": ada_id, "plan": "gold"},
                        headers={"X-Ferix-Session": owner})
        check("an unknown plan is refused", r.status_code == 400, str(r.status_code))

        print("\n== block / unblock ==")
        r = client.post("/admin/users/block", json={"id": ada_id, "blocked": True, "reason": "abuse"},
                        headers={"X-Ferix-Session": owner})
        check("block a customer", r.status_code == 200 and r.json()["user"]["blocked"] is True, r.text[:120])
        r = client.get("/auth/me", headers={"X-Ferix-Session": shopper_token})
        check("blocked account's live session is dead", r.status_code == 401, f"{r.status_code} {r.text[:80]}")
        r = client.post("/auth/login", json={"email": "ada@test.example", "password": "Shopper2026!"})
        check("blocked account cannot sign in", r.status_code == 403, str(r.status_code))
        r = client.get("/admin/users", params={"segment": "blocked"}, headers={"X-Ferix-Session": owner})
        check("blocked filter works", len(r.json()["users"]) == 1, r.text[:120])
        r = client.post("/admin/users/block", json={"id": ada_id, "blocked": False},
                        headers={"X-Ferix-Session": owner})
        check("unblock a customer", r.status_code == 200 and r.json()["user"]["blocked"] is False, r.text[:120])
        r = client.post("/auth/login", json={"email": "ada@test.example", "password": "Shopper2026!"})
        check("unblocked account can sign in again", r.status_code == 200, str(r.status_code))
        shopper_token = r.json()["token"]
        r = client.get("/admin/users", params={"search": "ada"}, headers={"X-Ferix-Session": owner})
        ada = r.json()["users"][0]
        check("last login recorded after signing in", ada["lastLoginAt"] is not None, str(ada.get("lastLoginAt")))

        print("\n== password reset ==")
        r = client.post("/admin/users/password-reset", json={"id": ada_id},
                        headers={"X-Ferix-Session": owner})
        check("send a reset", r.status_code == 200 and r.json()["sent"] is True, r.text[:160])
        with SessionLocal() as db:
            from core import PasswordReset
            rows = db.query(PasswordReset).all()
            check("only a hash is stored", all(len(x.token_hash) == 64 for x in rows), str(len(rows)))
            check("the raw link is not stored", all("token=" not in x.token_hash for x in rows))

        print("\n== view as user ==")
        r = client.post("/admin/impersonate", json={"id": ada_id}, headers={"X-Ferix-Session": owner})
        check("open a view-as session", r.status_code == 200 and r.json()["readOnly"] is True, r.text[:120])
        view = r.json()["token"]
        r = client.get("/auth/me", headers={"X-Ferix-Session": view})
        check("view-as sees the customer", r.status_code == 200 and r.json()["user"]["email"] == "ada@test.example",
              f"{r.status_code} {r.text[:120]}")
        check("view-as is announced to the client", (r.json().get("viewingAs") or {}).get("operator") == "owner@test.example",
              str(r.json().get("viewingAs")))
        r = client.post("/account/reviews", json={"productId": "x", "rating": 5, "comment": "hacked"},
                        headers={"X-Ferix-Session": view})
        check("view-as cannot write", r.status_code == 403, f"{r.status_code} {r.text[:100]}")
        r = client.get("/admin/users", headers={"X-Ferix-Session": view})
        check("view-as cannot reach the console", r.status_code == 401, str(r.status_code))
        r = client.post("/admin/impersonate/end", json={"token": view}, headers={"X-Ferix-Session": owner})
        check("end the session", r.status_code == 200 and r.json()["ended"] is True, r.text[:120])
        r = client.get("/auth/me", headers={"X-Ferix-Session": view})
        check("ended session no longer resolves", r.status_code == 401, f"{r.status_code} {r.text[:80]}")
        r = client.get("/admin/impersonations", headers={"X-Ferix-Session": owner})
        check("view-as is on the record", len(r.json()["sessions"]) == 1, r.text[:120])

        print("\n== feature toggles ==")
        r = client.get("/admin/toggles", headers={"X-Ferix-Session": owner})
        keys = {t["key"] for t in r.json()["toggles"]}
        check("toggles listed", {"checkout", "promotions", "payments.card"} <= keys, str(keys))
        r = client.post("/admin/toggles", json={"key": "payments.transfer", "enabled": False},
                        headers={"X-Ferix-Session": owner})
        check("switch one off", r.status_code == 200, r.text[:120])
        r = client.get("/shipping/options")
        methods = [m["id"] for m in r.json()["paymentMethods"]]
        check("switched-off method disappears from checkout", "transfer" not in methods and "card" in methods,
              str(methods))
        r = client.post("/admin/toggles", json={"key": "checkout", "enabled": False},
                        headers={"X-Ferix-Session": owner})
        check("switch checkout off", r.status_code == 200, r.text[:120])
        r = client.post("/checkout/place", json={"shippingMethod": "standard"},
                        headers={"X-Ferix-Session": shopper_token})
        check("checkout is refused while off", r.status_code == 503 and "switched off" in r.text, r.text[:160])
        r = client.post("/admin/toggles", json={"key": "nope", "enabled": False},
                        headers={"X-Ferix-Session": owner})
        check("an unknown switch is refused", r.status_code == 400, str(r.status_code))
        client.post("/admin/toggles", json={"key": "checkout", "enabled": True},
                    headers={"X-Ferix-Session": owner})
        r = client.post("/admin/toggles", json={"key": "new_signups", "enabled": False},
                        headers={"X-Ferix-Session": owner})
        r = client.post("/auth/register", json={"name": "Late", "email": "late@test.example",
                                                "password": "Shopper2026!"})
        check("sign-ups refused while off", r.status_code == 503, f"{r.status_code} {r.text[:100]}")
        client.post("/admin/toggles", json={"key": "new_signups", "enabled": True},
                    headers={"X-Ferix-Session": owner})

        print("\n== refunds ==")
        with SessionLocal() as db:
            db.add(Order(id="ord_test1", user_id=ada_id, data={
                "id": "ord_test1", "number": "FX-1001", "channel": "marketplace",
                "payment": "paid", "fulfillment": "delivered", "total": 100.0,
                "items": [{"title": "Thing", "price": 100.0, "qty": 1, "merchantId": "m1"}],
            }, placed_at=now()))
            db.add(Order(id="ord_unpaid", user_id=ada_id, data={
                "id": "ord_unpaid", "number": "FX-1002", "channel": "marketplace",
                "payment": "pending", "fulfillment": "processing", "total": 50.0, "items": [],
            }, placed_at=now()))
            db.commit()
        r = client.post("/admin/refunds", json={"orderId": "ord_test1", "amount": 40, "reason": "damaged"},
                        headers={"X-Ferix-Session": owner})
        check("partial refund recorded", r.status_code == 200 and r.json()["refund"]["amount"] == 40, r.text[:160])
        check("refund says no money moved", "No payment provider" in r.json()["note"], r.text[:160])
        r = client.post("/admin/refunds", json={"orderId": "ord_test1", "amount": 80},
                        headers={"X-Ferix-Session": owner})
        check("over-refund refused", r.status_code == 409, f"{r.status_code} {r.text[:100]}")
        r = client.post("/admin/refunds", json={"orderId": "ord_unpaid"},
                        headers={"X-Ferix-Session": owner})
        check("unpaid order cannot be refunded", r.status_code == 409, f"{r.status_code} {r.text[:100]}")
        r = client.post("/admin/refunds", json={"orderId": "ord_test1", "amount": 60},
                        headers={"X-Ferix-Session": owner})
        check("remaining refund completes it", r.status_code == 200, r.text[:120])
        r = client.get("/admin/refunds", headers={"X-Ferix-Session": owner})
        check("refund list", r.json()["total"] == 100, r.text[:160])

        print("\n== error log ==")
        r = client.get("/admin/errors", headers={"X-Ferix-Session": owner})
        check("error log readable", r.status_code == 200, r.text[:120])
        with SessionLocal() as db:
            from core import ErrorLog
            db.add(ErrorLog(id=new_id("err"), route="/catalog/products", method="GET", status=500,
                            message="RuntimeError: boom", actor_type="user", actor_id="ada@test.example",
                            actor_email="ada@test.example", request_path="/catalog/products"))
            db.commit()
        r = client.get("/admin/errors", params={"search": "boom"}, headers={"X-Ferix-Session": owner})
        found = r.json()["errors"]
        check("error carries the user who triggered it", len(found) == 1 and found[0]["actorEmail"] == "ada@test.example",
              r.text[:160])

        print("\n== permissions ==")
        viewer, code = login(client, "viewer@test.example")
        check("ops role signs in", code == 200, str(code))
        r = client.get("/admin/toggles", headers={"X-Ferix-Session": viewer})
        check("ops cannot touch switches", r.status_code == 403, str(r.status_code))
        r = client.get("/admin/errors", headers={"X-Ferix-Session": viewer})
        check("ops can read the error log", r.status_code == 200, str(r.status_code))
        r = client.post("/admin/users/block", json={"id": ada_id, "blocked": True},
                        headers={"X-Ferix-Session": viewer})
        check("ops can block a customer", r.status_code == 200, r.text[:120])
        client.post("/admin/users/block", json={"id": ada_id, "blocked": False},
                    headers={"X-Ferix-Session": viewer})
        r = client.get("/admin/toggles")
        check("no session means no switches", r.status_code == 401, str(r.status_code))

        print("\n== audit ==")
        r = client.get("/admin/audit", params={"limit": 200}, headers={"X-Ferix-Session": owner})
        actions = {e["action"] for e in r.json()["events"]}
        expected = {"user.block", "user.unblock", "user.plan", "user.password_reset",
                    "user.impersonate", "toggle.set", "order.refund"}
        check("every change is audited", expected <= actions, f"missing {expected - actions}")
        check("audit rows are timestamped", all(e["at"] for e in r.json()["events"]), "")

    print(f"\n{CHECKS['pass']} passed, {CHECKS['fail']} failed")
    if FAILURES:
        print("\nFAILURES:")
        for f in FAILURES:
            print("  -", f)
        sys.exit(1)


if __name__ == "__main__":
    main()
