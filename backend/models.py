"""Admin-managed inference endpoints. No provider credentials leave the API."""
import asyncio
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
from time import monotonic
from urllib.parse import urlsplit

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, HTTPException, Request, Response

from .database import db, identity, require, check

router = APIRouter()
DEEPSEEK = "https://api.deepseek.com"
LOCAL = ("ollama", "local")
FIELDS = "id,name,kind,model,base,secret,revision,tested,healthy,latency"
ENV = dict(id=-1, name="DeepSeek", kind="deepseek", model="deepseek-flash",
           base=DEEPSEEK, secret="", revision="env", tested=None, healthy=None, latency=None)


def local_bases():
    bases = ["http://127.0.0.1:11434", "http://127.0.0.1:1234/v1",
             "http://127.0.0.1:8001/v1", "http://127.0.0.1:8080/v1"]
    bases.extend(v.strip().rstrip("/") for v in os.getenv("WAGNER_LOCAL_BASES", "").split(",") if v.strip())
    return list(dict.fromkeys(bases))


def base_url(kind, value):
    check(isinstance(value, str) and len(value) <= 256, "服务地址格式错误")
    base = value.strip().rstrip("/")
    if kind == "deepseek":
        check(base == DEEPSEEK, "DeepSeek 地址固定")
        return base
    check(re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*", base),
          "请填写基础地址，不含凭据、参数或接口后缀")
    if kind in LOCAL:
        check(base in local_bases(), "本地地址未获准，请检查 WAGNER_LOCAL_BASES")
    else:
        parts = urlsplit(base)
        check(kind == "api" and parts.scheme == "https" and "." in parts.netloc
              and ":" not in parts.netloc and not base.endswith("/chat/completions"),
              "云端请使用 HTTPS 标准端口，填写基础地址，通常以 /v1 结尾")
    return base


async def destination(config, path):
    base = base_url(config["kind"], config["base"])
    url = base + path
    if config["kind"] != "api":
        return url, {}, {}
    # Resolve once, check every address, then connect to a checked address with original TLS SNI.
    host = urlsplit(base).hostname
    records = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    addresses = [ipaddress.ip_address(row[4][0]) for row in records]
    if not addresses or any(not ip.is_global or ip.is_multicast or ip.is_reserved
                            or getattr(ip, "ipv4_mapped", None) for ip in addresses):
        raise ValueError("non-public address")
    ip = min(addresses, key=lambda addr: addr.version)
    return httpx.URL(url).copy_with(host=str(ip)), {"Host": host}, {"sni_hostname": host}


def vault(create=False):
    key = os.getenv("WAGNER_MASTER_KEY", "").strip()
    if not key:
        path = Path(os.environ.get("DB", "game.db")).with_suffix(".wagner.key")
        if create and not path.exists():
            with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as f:
                f.write(Fernet.generate_key())
        key = path.read_bytes()
    return Fernet(key)


def token(config):
    if config["id"] == -1:
        return os.getenv("DEEPSEEK_API_KEY", "").strip()
    if not config["secret"]:
        return ""
    return vault().decrypt(config["secret"].encode()).decode()


def selected(c):
    row = c.execute("select selected from ai_default where id=1").fetchone()
    return row[0] if row else -1


def find(c, i):
    if i == -1:
        return ENV if os.getenv("DEEPSEEK_API_KEY", "").strip() else None
    row = c.execute("select "+FIELDS+" from ai_models where id=?", (i,)).fetchone()
    return dict(zip(FIELDS.split(","), row)) if row else None


def active(c):
    return find(c, selected(c))


def public(config):
    if not config:
        return dict(enabled=False, provider=None, revision=None, thinking=False)
    name = config["name"]
    destination_name = "本地服务" if config["kind"] in LOCAL else urlsplit(config["base"]).hostname
    return dict(enabled=True, provider=name, destination=destination_name,
                revision=config["revision"], thinking=config["kind"] == "deepseek")


def admin(c, r, op):
    require(identity(c, r)[0] == "admin")
    r.state.operation = "ai-"+op


def checked(c, data):
    i = data.get("id")
    check(type(i) is int and -1 <= i < 2**53, "无效模型")
    current = find(c, i)
    check(current and current["revision"] == data.get("revision"), "配置已变化，请刷新")
    return current


@router.get("")
def listing(r: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with db(readonly=True) as c:
        admin(c,r,"model")
        items = []
        for i in [-1]+[row[0] for row in c.execute("select id from ai_models order by id desc")]:
            cfg = find(c,i)
            if cfg:
                items.append({**{k:v for k,v in cfg.items() if k!="secret"},
                              "hasKey":i==-1 or bool(cfg["secret"])})
        return dict(items=items, selected=selected(c) if active(c) else 0, bases=local_bases())


@router.post("/save")
def save(data: dict, r: Request):
    with db() as c:
        admin(c,r,"save")
        prev = checked(c,data) if "id" in data else None
        check(not prev or prev["id"]>0, "环境变量模型为只读")
        name, kind, model, key = [data.get(k,"") for k in ("name","kind","model","key")]
        check(all(isinstance(v,str) for v in (name,kind,model,key)), "参数格式错误")
        name, model, key = name.strip(), model.strip(), key.strip()
        check(re.fullmatch(r"[\w .()（）·+-]{1,32}",name) and not name.startswith("sk-"),"请填写不超过 32 字的显示名称")
        check(re.fullmatch(r"[\w./:+@-]{1,128}",model) and not model.startswith("sk-"),"请填写有效的模型 ID")
        base = base_url(kind,data.get("base"))
        i = prev["id"] if prev else 0
        check(not c.execute("select 1 from ai_models where name=? and id!=?", (name,i)).fetchone(), "模型名称已存在")
        check(not i or selected(c)!=i,"请先切换默认模型或启用离线提示")
        secret = ""
        if key:
            check(re.fullmatch(r"[!-~]{1,1024}",key), "密钥格式错误")
            try:
                secret = vault(True).encrypt(key.encode()).decode()
            except (OSError, ValueError):
                raise HTTPException(503,"无法使用模型加密密钥，请检查服务端配置") from None
        elif prev and prev["base"]==base and prev["kind"]==kind and not data.get("clearKey"):
            secret = prev["secret"]
        check(kind in LOCAL or secret, "云端 API 需要密钥，变更地址后需重新填写")
        values = name,kind,model,base,secret,secrets.token_hex(12)
        if i:
            c.execute("""update ai_models set name=?,kind=?,model=?,base=?,secret=?,revision=?,
                      tested=null,healthy=null,latency=null where id=?""",(*values,i))
        else:
            i = c.execute("insert into ai_models(name,kind,model,base,secret,revision) values(?,?,?,?,?,?)",values).lastrowid
        r.state.audit_target = "模型 #"+str(i)
        return {"id":i}


@router.post("/select")
def select(data: dict, r: Request):
    with db() as c:
        admin(c,r,"select")
        i = data.get("id")
        if type(i) is not int or i!=0:
            cfg = checked(c,data)
            check(i==-1 or cfg["healthy"]==1,"请先通过连接测试")
        c.execute("insert or replace into ai_default values(1,?)",(i,))
        r.state.audit_target = "模型 #"+str(i) if i else "离线提示"
        return True


@router.post("/delete")
def delete(data: dict,r: Request):
    with db() as c:
        admin(c,r,"delete")
        i = checked(c,data)["id"]
        check(i>0 and selected(c)!=i,"环境变量或正在使用的模型不能删除")
        c.execute("delete from ai_models where id=?",(i,))
        r.state.audit_target = "模型 #"+str(i)
        return True


async def completion(config, messages, deep, probe=False):
    ollama = config["kind"]=="ollama"
    path = "/api/chat" if ollama else "/chat/completions"
    url, headers, extensions = await destination(config,path)
    key = token(config)
    if key:
        headers["Authorization"]="Bearer "+key
    payload = dict(model=config["model"],messages=messages,stream=True)
    if ollama:
        payload["options"] = {"num_predict":32 if probe else 850}
    else:
        payload["max_tokens"]=32 if probe else 2048 if deep else 850
        if config["kind"]=="deepseek":
            payload["thinking"]={"type":"enabled" if deep else "disabled"}
    async with httpx.AsyncClient(timeout=75, trust_env=False, follow_redirects=False) as client:
        async with client.stream("POST",url,headers=headers,extensions=extensions,json=payload) as res:
            res.raise_for_status()
            size=0
            async for line in res.aiter_lines():
                size+=len(line)
                if size>1_000_000:
                    raise ValueError("response too large")
                if not line.strip():
                    continue
                if ollama:
                    packet=json.loads(line)
                    part=packet.get("message",{}).get("content")
                    if isinstance(part,str) and part:
                        yield part
                    if packet.get("done"):
                        return
                elif line.startswith("data:"):
                    raw=line[5:].strip()
                    if raw=="[DONE]":
                        return
                    choices=json.loads(raw).get("choices")
                    if choices:
                        choice=choices[0]
                        if choice.get("finish_reason") not in (None,"stop"):
                            raise ValueError("incomplete")
                        part=choice["delta"].get("content")
                        if isinstance(part,str) and part:
                            yield part
            raise ValueError("truncated")


ERRORS=(httpx.HTTPError,TimeoutError,OSError,InvalidToken,ValueError,KeyError,TypeError,AttributeError,IndexError)


@router.post("/test")
async def test(data:dict,r:Request):
    with db(readonly=True) as c:
        admin(c,r,"test")
        cfg=checked(c,data)
    start=monotonic()
    error=""
    try:
        async with asyncio.timeout(85):
            result=[s async for s in completion(cfg,[{"role":"user","content":"Reply only OK"}],False,True)]
            if not "".join(result).strip():
                raise ValueError("empty")
    except httpx.HTTPStatusError as exc:
        error=f"服务返回 HTTP {exc.response.status_code}，请检查地址、模型 ID 和密钥"
    except ERRORS:
        error="连接失败，请检查地址、模型可用性、密钥及流式协议"
    latency=int(1000*(monotonic()-start))
    with db() as c:
        admin(c,r,"test")
        checked(c,data)
        c.execute("update ai_models set tested=unixepoch(),healthy=?,latency=? where id=?",
                  (int(not error),latency,cfg["id"]))
    r.state.audit_target=f"模型 #{cfg['id']} · "+("失败" if error else "通过")
    if error:
        raise HTTPException(502,error)
    return dict(latency=latency)


@router.post("/discover")
async def discover(data:dict,r:Request):
    with db(readonly=True) as c:
        admin(c,r,"discover")
    kind=data.get("kind")
    check(kind in LOCAL,"仅支持本地发现")
    base=base_url(kind,data.get("base"))
    try:
        async with httpx.AsyncClient(timeout=6,trust_env=False) as client:
            res=await client.get(base+("/api/tags" if kind=="ollama" else "/models"))
            res.raise_for_status()
            rows=res.json()["models" if kind=="ollama" else "data"]
            return [str(t["name" if kind=="ollama" else "id"])[:128] for t in rows[:100]]
    except ERRORS:
        raise HTTPException(502,"未能读取列表，请确认服务已启动，或手动填写模型 ID") from None
