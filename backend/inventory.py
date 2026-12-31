"""Worker-only Docker inventory. All candidate images come from operator configuration."""

import os, json, time, re, shutil, platform, subprocess
from .database import db
from .images import IMAGES, WEB, call


def approved():
    tags = {
        tag: [k for k, v in IMAGES.items() if v == tag] for tag in set(IMAGES.values())
    }
    for tag, kinds in json.loads(os.getenv("CR_APPROVED_IMAGES", "{}")).items():
        if (
            re.fullmatch(r"[a-z0-9][a-z0-9._/-]{0,110}:[\w.-]{1,40}", tag)
            and tag not in tags
        ):
            tags[tag] = [k for k in kinds if k in IMAGES]
    return tags


def inspect(cli, tag):
    try:
        return cli(
            "image",
            "inspect",
            tag,
            "--format",
            "{{.Id}} {{.Size}} {{.Os}} {{.Architecture}}",
        ).split()
    except subprocess.CalledProcessError:
        return ["", 0, "", ""]


def collect(cli):
    arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(
        platform.machine(), platform.machine()
    )
    rows = []
    for tag, kinds in approved().items():
        digest, size, osname, cpu = inspect(cli, tag)
        rows.append(
            (
                tag,
                digest,
                int(size),
                json.dumps(kinds if osname == "linux" and cpu == arch else []),
            )
        )
    with db() as c:
        c.execute("delete from inventory")
        c.execute("update images set present=0")
        for tag, digest, size, kinds in rows:
            c.execute(
                "insert into inventory values(?,?,?,?,unixepoch())",
                (tag, digest, size, kinds),
            )
            if digest and json.loads(kinds):
                c.execute(
                    "update images set image_id=coalesce(nullif(image_id,''),?),present=(coalesce(nullif(image_id,''),?)=?) where tag=?",
                    (digest, digest, digest, tag),
                )


def jobs(engine, limit):
    from .worker import cli

    with db() as c:
        row = c.execute(
            "select id,tag,kind,digest from operations where state='pending' order by id limit 1"
        ).fetchone()
        if not row:
            return
        i, tag, kind, digest = row
        if not tag:
            engine.checked = 0
            c.execute("update operations set state='done' where id=?", (i,))
            return
        if (
            c.execute(
                "select count(*) from labs where status in ('starting','running','closing')"
            ).fetchone()[0]
            >= limit
            or c.execute("select 1 from labs where status='queued'").fetchone()
        ):
            return
    state = "failed"
    probe = 900000000000000000 + i
    try:
        if (
            not digest
            or kind not in approved().get(tag, [])
            or inspect(cli, tag)[0] != digest
        ):
            raise ValueError()
        data = engine.start(probe, kind, digest)
        if not isinstance(data["text"], str) or not re.fullmatch(
            "[0-9a-f]{64}", data["digest"]
        ):
            raise ValueError()
        if kind in WEB:
            problem = call(engine.pool, probe, "/state")
            if {"cards": "numbers", "jugs": "capacity", "grid": "grid"}[
                kind
            ] not in problem:
                raise ValueError()
        state = "done"
    except Exception:
        state = "failed"
    finally:
        if probe in engine.list():
            engine.remove(probe)
        else:
            engine.clean(probe)
    with db() as c:
        old = c.execute("select image_id from images where tag=?", (tag,)).fetchone()
        if (
            old
            and old[0] != digest
            and c.execute(
                "select 1 from launches join labs using(id) where tag=? and status in ('starting','running','closing')",
                (tag,),
            ).fetchone()
        ):
            state = "failed"
        if state == "done":
            c.execute(
                "insert into images(tag,enabled,present,image_id) values(?,1,1,?) on conflict(tag) do update set image_id=excluded.image_id,present=1",
                (tag, digest),
            )
            c.execute("insert or replace into bindings values(?,?)", (kind, tag))
        c.execute("update operations set state=? where id=?", (state, i))
        c.execute(
            "insert into audit(actor,op,target) values('system','image-check',?)",
            (f"{tag} · {kind} · {state}",),
        )


def sample(engine, cli):
    ids = engine.list()
    nodes = {}
    if ids:
        rows = cli(
            "inspect",
            "--format",
            "{{.Name}} {{.HostConfig.NetworkMode}} {{.State.Status}} {{.Id}} {{.Image}}",
            *[engine.prefix + str(i) for i in ids],
        ).splitlines()
        for line in rows:
            name, network, state, cid, digest = line.split()
            nodes[name.rsplit("-", 1)[-1]] = dict(
                network=network, state=state, cid=cid[:12], digest=digest
            )
    cpu = [int(v) for v in open("/proc/stat").readline().split()[1:9]]
    prev = getattr(engine, "last_cpu", None)
    engine.last_cpu = cpu
    rate = (
        None
        if not prev
        else round(100 * (1 - (cpu[3] - prev[3]) / max(1, sum(cpu) - sum(prev))), 1)
    )
    mem = {k.rstrip(":"): int(v) for k, v, *_ in map(str.split, open("/proc/meminfo"))}
    disk = shutil.disk_usage("/data")
    used = round(100 * (1 - mem["MemAvailable"] / mem["MemTotal"]), 1)
    space = round(100 * disk.used / disk.total, 1)
    data = dict(
        nodes=nodes,
        cpu=rate,
        memory=used,
        disk=space,
        total=mem["MemTotal"],
        diskTotal=disk.total,
    )
    with db() as c:
        c.execute(
            "insert or replace into snapshots values(1,unixepoch(),?)",
            (json.dumps(data),),
        )
        c.execute(
            "insert or replace into telemetry values(unixepoch()/60,?,?,?,?)",
            (rate, used, space, c.execute(
                "select count(*) from labs where status='running'"
            ).fetchone()[0]),
        )
        c.execute("delete from telemetry where minute<=unixepoch()/60-1440")
