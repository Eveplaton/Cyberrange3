"""Run separately with python -m backend.test_audit."""

import os
import sqlite3
import tempfile
from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as folder:
        path = os.environ["DB"] = folder + "/audit.db"
        password = os.environ["ADMIN_PASSWORD"] = "temporary-audit-password"
        c = sqlite3.connect(path)
        c.execute(
            "create table audit(actor text, op text, target text, at text default current_timestamp)"
        )
        c.execute("insert into audit(actor,op,target) values('admin','add','legacy')")
        c.commit()
        c.close()
        from .app import app
        from .database import db

        root, guest, member = [TestClient(app) for _ in range(3)]

        def post(client, op, name, **extra):
            return client.post(
                "/api/access/" + op, json={"name": name, "password": password, **extra}
            )

        assert post(root, "login", "admin").is_success
        assert post(member, "register", "reader").is_success
        assert (
            post(member, "login", "reader", password="incorrect-temp").status_code
            == 400
        )
        assert post(member, "login", "reader").is_success
        assert post(member, "add", "blocked").status_code == 403
        assert post(guest, "add", "anonymous").status_code == 403
        assert member.get("/api/audit?q=sensitive-query").status_code == 403
        assert member.get("/api/v1/bank").status_code == 403
        assert member.post("/api/access/add", json=[]).status_code == 422

        def rows(**params):
            response = root.get("/api/audit", params=params)
            assert response.status_code == 200, response.text
            assert response.headers["cache-control"] == "private, no-store"
            return response.json()["items"]

        data = rows()
        assert all(
            s not in str(data)
            for s in (
                password,
                "incorrect-temp",
                "sensitive-query",
                member.cookies.get("sid"),
            )
        )
        assert any(x["target"] == "legacy" and x["status"] is None for x in data)
        assert len(rows(op="register", q="reader", result="success")) == 1
        assert len(rows(result="denied")) == 4
        (item,) = rows(op="add", q="blocked", result="denied")
        assert (item["actor"], item["path"], item["status"]) == (
            "reader",
            "/api/access/add",
            403,
        ), item
        assert rows(q="anonymous")[0]["actor"] is None
        assert rows(op="login", result="failed")[0]["actor"] is None
        assert rows(op="add", result="failed")[0]["actor"] == "reader"
        assert member.post("/api/events", json={}).status_code == 403
        assert rows(op="new-event")[0]["path"] == "/api/events"
        assert (
            member.post(
                "/api/events/1/notice", json={"value": "private-notice"}
            ).status_code
            == 403
        )
        assert rows(op="notice")[0]["path"] == "/api/events/1/notice"
        assert "private-notice" not in str(rows())
        with db() as c:
            assert not c.execute(
                "select 1 from users where login in ('blocked','anonymous')"
            ).fetchone()
        assert post(root, "role", "审计员", items=["查看审计"]).is_success
        assert post(root, "assign", "reader", items=["审计员"]).is_success
        assert member.get("/api/audit").is_success
        assert post(member, "add", "stillblocked").status_code == 403
        assert post(root, "assign", "reader", items=[]).is_success
        assert member.get("/api/audit").status_code == 403
        for _ in range(26):
            assert guest.get("/api/audit").status_code == 403
        first = rows()
        assert (
            len(first) == 25 and rows(before=first[-1]["id"])[0]["id"] < first[-1]["id"]
        )
        print("Audit PASS")


if __name__ == "__main__":
    run()
