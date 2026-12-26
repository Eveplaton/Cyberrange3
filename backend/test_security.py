import os, tempfile, time
from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as t:
        os.environ.update(
            DB=t + "/test.db", ADMIN_PASSWORD="Test-admin-123", CR_CAPTCHA="1"
        )
        from .app import app
        from .security import code

        a, b, g = [TestClient(app) for i in range(3)]

        def post(client, path, status=200, **data):
            resp = client.post("/api/" + path, json=data)
            assert resp.status_code == status, (path, resp.status_code, resp.text)
            return resp.json()

        pw = os.environ["ADMIN_PASSWORD"]
        login = "access/login"
        post(a, login, name="admin", password=pw)
        assert a.get("/api/security/overview").status_code == 200
        assert g.get("/api/security/overview").status_code == 403
        key = post(a, "security/mode", value="invite")
        data = dict(name="student", password="test-student-123")
        post(g, "access/register", 400, **data)
        q = g.get("/api/security/challenge").json()
        post(
            g,
            "access/register",
            **data,
            invite=key,
            challenge=q["id"],
            answer=str(sum(map(int, q["text"].split("+")))),
        )
        post(g, login, **data)
        post(g, "security/mode", 403, value="closed")
        post(a, "security/revoke", value="student")
        assert not g.get("/api/access").json()["user"]
        post(g, login, **data)
        post(
            g, "security/password", password=data["password"], value="test-updated-123"
        )
        assert not g.get("/api/access").json()["user"]
        for i in range(6):
            post(b, login, 400, **data)
        post(b, login, 429, **data)
        secret = post(a, "security/setup", password=pw)
        n = int(time.time() // 30)
        otp = code(secret, n - 1)
        post(a, "security/enable", password=pw, otp=otp)
        post(b, login, 400, name="admin", password=pw, otp=otp)
        post(b, login, name="admin", password=pw, otp=code(secret, n))
        post(a, "security/block", value="192.0.2.100")
        assert (
            TestClient(app, client=("192.0.2.100", 4321)).get("/api/access").status_code
            == 403
        )
        print("Security PASS")


if __name__ == "__main__":
    run()
