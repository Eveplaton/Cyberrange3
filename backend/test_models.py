"""Offline tests. RUN_LOCAL_OLLAMA=1 exercises a real, prestarted local service."""
import os
import json
import tempfile
import secrets
from unittest.mock import patch, AsyncMock

import httpx
from fastapi.testclient import TestClient


def run(folder):
    password = secrets.token_urlsafe(24)
    os.environ.update(ADMIN_PASSWORD=password, DB=folder+"/demo.db", DEEPSEEK_API_KEY="",
                      CR_HTTPS="0", CR_CAPTCHA="0", WAGNER_MASTER_KEY="",
                      WAGNER_DAILY="20", WAGNER_TOTAL="50")
    from .app import app
    from .database import db
    from .models import local_bases

    a, b = TestClient(app), TestClient(app)
    for client, name in ((a,"admin"),(b,"learner")):
        data=dict(name=name,password=password)
        if name!="admin":
            assert client.post("/api/access/register",json=data).is_success
        assert client.post("/api/access/login",json=data).is_success

    base="/api/admin/models"
    def post(op, data, status=200):
        res=a.post(base+"/"+op,json=data)
        assert res.status_code==status,(op,res.status_code,res.text[:120])
        return res.json()

    def items():
        return a.get(base).json()["items"]

    assert b.get(base).status_code==403
    for op in ("select","save","delete","test","discover"):
        assert b.post(base+"/"+op,json={}).status_code==403
    secret=secrets.token_hex(24)
    cloud=dict(name="Remote",kind="api",base="https://example.org/v1",model="test",key=secret)
    for url in ["http://example.org","https://user:pass@example.org","https://example.org/v1?token=123"]:
        post("save",{**cloud,"base":url},400)
    post("save",{**cloud,"kind":"local","base":"http://192.168.1.2"},400)
    post("save",cloud)
    x=items()[0]
    assert "secret" not in x and secret not in str(x)
    with db(readonly=True) as c:
        assert secret not in c.execute("select secret from ai_models").fetchone()[0]
    post("save",{**x,"base":"https://elsewhere.org"},400)
    post("select",x,400)
    requests=[]
    def provider(r):
        requests.append(r)
        if r.url.path=="/api/tags":
            return httpx.Response(200,json={"models":[{"name":"qwen"}]})
        if r.url.path=="/api/chat":
            assert "authorization" not in r.headers
            return httpx.Response(200,text='{"message":{"content":"你好"},"done":true}\n')
        assert r.headers["authorization"]=="Bearer "+secret
        assert r.headers["host"]=="example.org" and r.extensions["sni_hostname"]=="example.org"
        assert r.url.host=="93.184.216.34" and r.url.path=="/v1/chat/completions"
        assert "thinking" not in json.loads(r.content)
        return httpx.Response(200,text='data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n')
    orig=httpx.AsyncClient
    with patch("backend.models.httpx.AsyncClient",side_effect=lambda **kw:orig(
            transport=httpx.MockTransport(provider),**kw)),patch("asyncio.BaseEventLoop.getaddrinfo",new_callable=AsyncMock) as dns:
        dns.return_value=[(None,None,None,None,("127.0.0.1",443))]
        post("test",x,502)
        assert not requests
        dns.return_value=[(None,None,None,None,("93.184.216.34",443))]
        post("test",x)
        post("select",x)
        post("delete",x,400)
        h=b.get("/api/wagner/history").json()
        assert h["provider"]=="Remote" and secret not in str(h)
        question=dict(text="解释状态码",consent=True,revision=h["revision"])
        assert "hello" in b.post("/api/wagner/chat",json=question).text
        local=dict(name="Local",kind="ollama",model="qwen",base=local_bases()[0])
        assert post("discover",local)==["qwen"]
        post("save",local)
        y=items()[0]
        post("test",y)
        post("select",y)
        assert b.post("/api/wagner/chat",json=question).status_code==409
        question["revision"]=y["revision"]
        assert "你好" in b.post("/api/wagner/chat",json=question).text
        post("save",{**x,"name":"Remote2"})
        post("test",x,400)
        post("test",items()[1])
        post("select",dict(id=0))
        assert not b.get("/api/wagner/history").json()["enabled"]
        post("delete",y)
    with db(readonly=True) as c:
        logs=c.execute("select op,target from audit where op like 'ai-%'").fetchall()
        assert secret not in str(logs) and any(row[0]=="ai-select" for row in logs)
    print("PASS admin, encryption, DNS, isolated keys, streaming, consent, stale updates, offline, audit")
    if os.getenv("RUN_LOCAL_OLLAMA")=="1":
        local.update(model="qwen2.5-coder:7b",base=os.environ["WAGNER_LOCAL_BASES"])
        assert local["model"] in post("discover",local)
        post("save",local)
        y=items()[0]
        print(post("test",y))
        post("select",y)
        res=b.post("/api/wagner/chat",json={**question,"revision":y["revision"]})
        assert '"done"' in res.text,res.text[:150]
        print("PASS live Ollama via Wagner", len(res.text))


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
