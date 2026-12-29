"""Verify the three Web rooms with real isolated Docker instances on Linux."""

import tempfile, os, sys, secrets
from collections import deque
from fractions import Fraction


def solution(p):
    if "numbers" in p:

        def search(ns):
            if len(ns) == 1:
                return [] if ns[0] == 24 else None
            for i, a in enumerate(ns):
                for j, b in enumerate(ns):
                    if i == j:
                        continue
                    for op, res in [
                        ("+", a + b),
                        ("-", a - b),
                        ("*", a * b),
                        ("/", a / b if b else None),
                    ]:
                        if res is None:
                            continue
                        rest = search(
                            [x for k, x in enumerate(ns) if k not in (i, j)] + [res]
                        )
                        if rest is not None:
                            return [[i, j, op]] + rest

        return search(list(map(Fraction, p["numbers"])))
    if "capacity" in p:
        cap = p["capacity"]
        todo = deque([([12, 0, 0], [])])
        seen = set()
        while todo:
            a, path = todo.popleft()
            if tuple(a) in seen:
                continue
            seen.add(tuple(a))
            if 1 in a:
                return path
            for i in range(3):
                for j in range(3):
                    if i == j:
                        continue
                    b = a.copy()
                    n = min(a[i], cap[j] - a[j])
                    b[i] -= n
                    b[j] += n
                    todo.append((b, path + [[i, j]]))

    def fill(g):
        if "0" not in g:
            return g
        best = None
        for i, v in enumerate(g):
            if v != "0":
                continue
            r, c = divmod(i, 9)
            choices = (
                set("123456789")
                - set(g[r * 9 : r * 9 + 9] + g[c::9])
                - set(
                    g[k]
                    for k in range(81)
                    if k // 27 == i // 27 and k % 9 // 3 == c // 3
                )
            )
            if not choices:
                return
            if not best or len(choices) < len(best[1]):
                best = i, choices
        i, choices = best
        for x in choices:
            result = fill(g[:i] + x + g[i + 1 :])
            if result:
                return result

    return fill(p["grid"])


def test_logic():
    from .puzzle import BOARDS, HANDS, valid, new

    for p in [
        *({"grid": x} for x in BOARDS),
        *({"numbers": x} for x in HANDS),
        new("jugs"),
    ]:
        assert valid(p, solution(p)) and not valid(p, []), p
    print("22 puzzle variants PASS")


def run():
    from .app import app
    from .database import db
    from .worker import Docker, tick
    from .images import WEB, IMAGES
    from fastapi.testclient import TestClient

    a, b, root = [TestClient(app) for _ in range(3)]

    def ok(r):
        assert r.is_success, (r.status_code, r.request.url)
        return r.json()

    def post(c, path, **data):
        return ok(c.post("/api/" + path, json=data))

    for client, name in [(root, "admin"), (a, "reader"), (b, "other")]:
        d = dict(name=name, password=os.environ["ADMIN_PASSWORD"])
        if name != "admin":
            post(client, "access/register", **d)
        post(client, "access/login", **d)
    with db() as c:
        engine = Docker(c.execute("select pool from runtime").fetchone()[0])
    try:
        tick(engine)
        for k in WEB:
            i = post(
                root,
                "v1/bank",
                kind=k,
                title=k,
                prompt="test",
                category="Web",
                points=100,
            )
            post(root, f"practice/{i}/publish", online=True, version=1)
            path = f"environments/0/{i}"
            from .inventory import sample
            from .worker import cli

            images = ok(root.get("/api/admin/images"))["images"]
            digest = next(x["digest"] for x in images if x["tag"] == IMAGES[k])
            post(root, "admin/images/register", tag=IMAGES[k], kind=k, digest=digest)
            tick(engine)
            assert ok(root.get("/api/admin/images"))["tasks"][0]["state"] == "done"
            toggle = "admin/images/" + IMAGES[k]
            assert b.post("/api/" + toggle, json={"enabled": False}).status_code == 403
            post(root, toggle, enabled=False)
            assert a.post("/api/" + path + "/start").status_code == 400
            post(root, toggle, enabled=True)
            lid = post(a, path + "/start")["id"]
            tick(engine)
            sample(engine, cli)
            snapshot = ok(root.get("/api/admin/topology"))
            node = next(n for n in snapshot["rows"] if n["id"] == lid)
            assert (
                node["network"] == "none"
                and node["digest"] == digest
                and node["state"] == "running"
            )
            post(root, f"admin/containers/{lid}/actions", action="extend")
            url = f"/api/rooms/{lid}"
            p = ok(a.get(url))["problem"]
            assert b.get(url).status_code == 403 and "flag" not in p
            assert b.post(url + "/check", json={"value": []}).status_code == 403
            assert not ok(a.post(url + "/check", json={"value": []}))["flag"]
            flag = ok(a.post(url + "/check", json={"value": solution(p)}))["flag"]
            assert flag.startswith("CTF{")
            assert post(a, f"practice/{i}/submit", value=flag, version=1)
            assert a.get(url).status_code == 403
            tick(engine)
            print(k, "live Docker, access, flag, expiry PASS")
        assert not engine.list()
    finally:
        for i in engine.list():
            engine.remove(i)


if __name__ == "__main__":
    test_logic()
    if "--docker" in sys.argv:
        with tempfile.TemporaryDirectory() as d:
            os.environ.update(DB=d + "/test.db", ADMIN_PASSWORD=secrets.token_hex(16))
            run()
