"""Local-only DeepSeek protocol and access tests. Never contacts a provider."""
import json
import os
import secrets
import tempfile
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient


def run(folder):
    password = secrets.token_urlsafe(20)
    os.environ.update(DB=folder+"/wagner.db", ADMIN_PASSWORD=password, CR_CAPTCHA="0",
                      CR_HTTPS="0", DEEPSEEK_API_KEY="", WAGNER_DAILY="4", WAGNER_TOTAL="5")
    from .app import app
    from .database import db

    def post(client, path, **data):
        r = client.post("/api/"+path, json=data)
        assert r.is_success, r.text
        return r.json()

    def login(name):
        client = TestClient(app)
        if name != "admin":
            post(client,"access/register",name=name,password=password)
        post(client,"access/login",name=name,password=password)
        return client

    admin, a, b = map(login, ("admin","student1","student2"))
    item = post(admin,"v1/bank",title="Private title",category="日志",points=100,
                prompt="Not for AI",kind="logs",answer="")
    post(admin,f"practice/{item}/publish",online=True,version=1)
    route = "/api/wagner/chat"
    history = "/api/wagner/history"
    q = dict(text="如何读日志",item=item,version=1,consent=True,deep=True)
    assert TestClient(app).post(route,json=q).status_code==403
    assert a.post(route,json=q).json()["offline"]
    assert a.post(route,json={**q,"version":2}).status_code==400
    assert a.post(route,json={**q,"text":"flag{private}"}).status_code==400
    os.environ["DEEPSEEK_API_KEY"]=secrets.token_hex()
    assert a.post(route,json={**q,"consent":False}).json()["offline"]
    requests=[]
    def provider(r):
        assert str(r.url)=="https://api.deepseek.com/chat/completions"
        assert r.headers["Authorization"]=="Bearer "+os.environ["DEEPSEEK_API_KEY"]
        body=json.loads(r.content)
        requests.append(body)
        assert body["stream"] and body["model"]=="deepseek-flash"
        for secret in ["student1","Private title","Not for AI",password]:
            assert secret not in str(body)
        payload=': keep-alive\n\ndata: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\n'
        for s in ["观察","字段"]:
            payload+="data: "+json.dumps(dict(choices=[dict(delta=dict(content=s))]))+"\n\n"
        if len(requests)!=3:
            payload+="data: [DONE]\n\n"
        return httpx.Response(200,text=payload)
    original=httpx.AsyncClient
    with patch("backend.models.httpx.AsyncClient",side_effect=lambda **opts:original(
            transport=httpx.MockTransport(provider),**opts)):
        def send(client, **kwargs):
            r=client.post(route,json={**q,**kwargs})
            assert r.status_code==200 and "hidden" not in r.text,r.text
            return [json.loads(s) for s in r.text.splitlines()]
        parts=send(a)
        assert [x.get("delta") for x in parts[1:-1]]==["观察","字段"]
        key=parts[-1]["done"]
        assert a.get(history).json()["chats"][0]["key"]==key
        assert b.get(history+"?key="+key).status_code==403
        assert b.post(route,json={**q,"key":key}).status_code==403
        assert b.post("/api/wagner/delete",json={"key":key}).status_code==403
        send(a,key=key,text="如何自测？",deep=False)
        assert requests[0]["thinking"]["type"]=="enabled"
        assert requests[1]["thinking"]["type"]=="disabled" and len(requests[1]["messages"])==4
        assert "offline" in send(a,key=key)[-1]
        assert len(a.get(history+"?key="+key).json()["messages"])==4
        send(a,item=None,version=None)
        assert "offline" in send(a)[-1]
        send(b)
        assert "offline" in send(b)[-1] and len(requests)==5
        assert post(a,"wagner/delete",key=key)
        assert a.get(history+"?key="+key).status_code==403
    with db(readonly=True) as c:
        assert not c.execute("select 1 from audit where instr(target,'如何读日志')").fetchone()
    event=post(admin,"events",title="Solo match",mode="solo",review="auto")
    base=f"events/{event}"
    post(admin,base+"/add-question",title="Demo",category="运维",points=50,prompt="题目",answer="42")
    post(admin,base+"/phase",value="报名中")
    post(a,base+"/solo")
    post(admin,base+"/phase",value="比赛中")
    assert a.post(route,json=q).status_code==403
    assert a.get(history).status_code==403
    print("PASS Wagner: offline, consent, privacy, streaming, isolation, quota, truncation, deletion, match lock")


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
