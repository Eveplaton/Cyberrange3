"""Images are provisioned by the operator, never by user input."""

import os
from pathlib import Path
import httpx
from .lesson import APPS

WEB = {"cards": "算式工坊 · 24 点", "jugs": "精确一升", "grid": "九宫信标"}
NAMES = {**APPS, **WEB}
IMAGES = {k: "cyberrange-lesson:v3" for k in APPS}
IMAGES.update({k: f"cyberrange-{k}:v1" for k in WEB})
ROOT = Path(os.environ.get("LAB_ROOT", "/var/lib/cyberrange-labs"))


def directory(pool, i):
    import uuid

    return ROOT / (uuid.UUID(pool).hex + "-" + str(int(i)))


def call(pool, i, path, value=None):
    transport = httpx.HTTPTransport(uds=str(directory(pool, i) / "app.sock"))
    with httpx.Client(transport=transport, timeout=2, trust_env=False) as client:
        url = "http://localhost" + path
        response = client.post(url, json=value) if path == "/check" else client.get(url)
        response.raise_for_status()
        return response.json()


def mapping(c):
    return {**IMAGES, **dict(c.execute("select kind,tag from bindings"))}


def available(c, kind):
    return c.execute(
        "select enabled and present from images where tag=?", (mapping(c)[kind],)
    ).fetchone()[0]
