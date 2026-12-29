"""Single local Docker reconciler. No API endpoint, shell, or user-supplied images."""

import json, logging, os, subprocess, time, uuid
from .database import db
from .schedule import sync
from .images import IMAGES, WEB, directory, call, available
import httpx

LIMIT = max(1, min(8, int(os.getenv("LAB_LIMIT", "8"))))


def cli(*args, timeout=8):
    return subprocess.run(
        ["docker", *args], timeout=timeout, capture_output=True, text=True, check=True
    ).stdout.strip()


class Docker:
    def __init__(self, pool):
        self.pool = pool
        self.checked = 0
        self.prefix = "cr-" + uuid.UUID(pool).hex + "-"
        self.label = "cyberrange.pool=" + pool

    def list(self):

        lines = cli(
            "ps",
            "-a",
            "--filter",
            "label=" + self.label,
            "--format",
            "{{.Names}} {{.State}}",
        ).splitlines()
        return {
            int(name[len(self.prefix) :]): state
            for name, state in map(str.split, lines)
            if name.startswith(self.prefix) and name[len(self.prefix) :].isdigit()
        }

    def inspect(self):
        if time.monotonic() - self.checked < 15 and self.checked:
            return
        from .inventory import collect

        collect(cli)
        self.checked = time.monotonic()

    def clean(self, i):
        d = directory(self.pool, i)
        if d.is_dir():
            (d / "app.sock").unlink(missing_ok=True)
            d.rmdir()

    def start(self, i, kind, pinned=None):
        if kind not in IMAGES:
            raise ValueError("unknown app")
        name = self.prefix + str(i)
        extra = []
        if kind in WEB:
            d = directory(self.pool, i)
            d.mkdir(mode=0o700, parents=True)
            os.chown(d, 10001, 10001)
            extra = ["--mount", f"type=bind,source={d},target=/socket"]
        cli(
            "run",
            "--detach",
            "--rm",
            "--pull=never",
            "--name",
            name,
            "--label",
            self.label,
            "--network=none",
            "--read-only",
            "--user=10001:10001",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--pids-limit=32",
            "--memory=128m",
            "--memory-swap=128m",
            "--cpus=0.5",
            "--log-driver=none",
            *extra,
            pinned or IMAGES[kind],
            kind,
            timeout=20,
        )
        for _ in range(20):
            try:
                if kind in WEB:
                    return call(self.pool, i, "/exercise")
                return json.loads(
                    cli("exec", name, "python", "-B", "/lesson.py", "read")
                )
            except (subprocess.CalledProcessError, httpx.HTTPError):
                time.sleep(0.25)
        raise RuntimeError("lesson not ready")

    def remove(self, i):
        cli("rm", "-f", self.prefix + str(i))
        self.clean(i)

    def stats(self):
        names = [
            self.prefix + str(i)
            for i, state in self.list().items()
            if state == "running"
        ]
        if not names:
            return {}
        return {
            int(n[len(self.prefix) :]): (mem.split("/")[0].strip(), cpu)
            for n, mem, cpu in (
                line.split("|")
                for line in cli(
                    "stats",
                    "--no-stream",
                    "--format",
                    "{{.Name}}|{{.MemUsage}}|{{.CPUPerc}}",
                    *names,
                ).splitlines()
            )
        }


def log(c, op, i):
    c.execute(
        "insert into audit(actor,op,target) values('system',?,?)", (op, f"实例 #{i}")
    )


def heartbeat(c, ready):
    c.execute("update runtime set seen=unixepoch(),ready=?", (ready,))


def tick(engine):
    current = engine.list()
    with db() as c:
        now = sync(c)
        c.execute(
            """update labs set status='closing' where status in ('queued','starting','running') and
            (expires<=? or (event=0 and not exists(select 1 from users where login=labs.owner and active=1)) or (event=0 and not exists(select 1 from releases where item=labs.task and version=labs.version and online=1))
              or (event>0 and not exists(select 1 from events where id=labs.event and
              ((labs.mode='match' and phase in ('比赛中','封榜中')) or (labs.mode='review' and phase='复现中')))))""",
            (now,),
        )
        active = dict(
            c.execute(
                "select id,status from labs where status in ('running','starting','closing')"
            )
        )
    for i in set(current) | set(active):
        state = active.get(i)
        if state == "running" and current.get(i) == "running":
            continue
        if i in current:
            engine.remove(i)
        elif isinstance(engine, Docker):
            engine.clean(i)
        with db() as c:
            failed = state in ("starting", "running")
            c.execute(
                "update labs set status=?,digest=null,material=null where id=? and status in ('running','closing','starting')",
                ("failed" if failed else "closed", i),
            )
            log(c, "lab-failed" if failed else "lab-recycled", i)
    if isinstance(engine, Docker):
        engine.inspect()
        from .inventory import jobs

        jobs(engine, LIMIT)
    with db() as c:
        if not isinstance(engine, Docker):
            c.execute("update images set present=1")
        heartbeat(c, 1)
        if (
            c.execute(
                "select count(*) from labs where status in ('starting','closing','running')"
            ).fetchone()[0]
            >= LIMIT
        ):
            return
        job = c.execute(
            "select id,kind from labs where status='queued' order by (mode='match') desc,id limit 1"
        ).fetchone()
        if not job:
            return
        i, kind = job
        if not available(c, kind):
            c.execute("update labs set status='failed' where id=?", (i,))
            log(c, "lab-failed", i)
            return
        if isinstance(engine, Docker):
            from .images import mapping

            tag = mapping(c)[kind]
            pinned = c.execute(
                "select image_id from images where tag=?", (tag,)
            ).fetchone()[0]
            c.execute("insert or replace into launches values(?,?,?)", (i, tag, pinned))
        c.execute("update labs set status='starting' where id=?", (i,))
    try:
        data = (
            engine.start(i, kind, pinned)
            if isinstance(engine, Docker)
            else engine.start(i, kind)
        )
        with db() as c:
            if c.execute(
                """update labs set status='running',expires=unixepoch()+1800,material=?,digest=?
                  where id=? and status='starting'""",
                (data["text"], data["digest"], i),
            ).rowcount:
                log(c, "lab-ready", i)
    except Exception:
        logging.exception("环境启动失败 #%s", i)
        if isinstance(engine, Docker) and i not in engine.list():
            engine.clean(i)
        with db() as c:
            c.execute("update labs set status='failed' where id=?", (i,))
            log(c, "lab-failed", i)


def main():
    import fcntl

    with open(os.environ["DB"] + ".worker", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with db() as c:
            engine = Docker(c.execute("select pool from runtime").fetchone()[0])
        next_sample = 0
        while True:
            try:
                tick(engine)
                if time.monotonic() >= next_sample:
                    samples = engine.stats()
                    with db() as c:
                        c.executemany(
                            "update labs set memory=?,cpu=? where id=?",
                            [(m, p, i) for i, (m, p) in samples.items()],
                        )
                    from .inventory import sample

                    try:
                        sample(engine, cli)
                    except Exception:
                        logging.exception("资源采样失败")
                    next_sample = time.monotonic() + 5
            except Exception:
                logging.exception("Docker worker unavailable")
                with db() as c:
                    if c.execute("select ready from runtime").fetchone()[0]:
                        log(c, "lab-offline", 0)
                    heartbeat(c, 0)
                time.sleep(4)
            time.sleep(1)


if __name__ == "__main__":
    main()
