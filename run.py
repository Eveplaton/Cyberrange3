import os, secrets, uvicorn
from pathlib import Path

if __name__ == "__main__":
    path = Path(".env")
    if not path.exists() or not any(
        x.startswith("ADMIN_PASSWORD=") for x in path.read_text().splitlines()
    ):
        with path.open("a") as f:
            f.write("\nADMIN_PASSWORD=" + secrets.token_urlsafe(18) + "\n")
    for line in path.read_text().splitlines():
        if line.startswith("ADMIN_PASSWORD="):
            os.environ.setdefault("ADMIN_PASSWORD", line.split("=", 1)[1].strip())
    uvicorn.run("backend.app:app", host="127.0.0.1", port=8000, proxy_headers=False)
