"""Fixed teaching application. Only a loopback HTTP server inside the lab."""

import hashlib
import json
import threading
import random
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.request import urlopen

APPS = {
    "logs": "日志分析实验室",
    "config": "安全配置检查",
    "timeline": "事件时间线还原",
}


def generate(kind):
    rng = random.SystemRandom()
    if kind == "logs":
        lines = [
            f"09:{i:02}  node-{rng.randint(1, 4)}  {rng.choice(['OK', 'WARN', 'ERROR'])}"
            for i in range(32)
        ]
        answer = str(sum(x.endswith("ERROR") for x in lines))
        prompt = "统计以下日志中 ERROR 级别的记录数，提交一个整数。"
    elif kind == "config":
        lines = []
        issues = []
        for i in range(1, 7):
            days = rng.choice([7, 14, 30, 60])
            enabled = rng.choice(["on", "off"])
            lines.append(f"S{i}   audit={enabled}   retention_days={days}")
            if enabled != "on" or days < 30:
                issues.append(f"S{i}")
        answer = ",".join(issues) or "OK"
        prompt = "要求开启审计且保留至少 30 天。按编号升序列出不合规服务器，用英文逗号连接，如 S1,S3。全部合规则填 OK。"
    else:
        assert kind == "timeline"
        events = list(
            zip(
                rng.sample(range(60), 6),
                "ABCDEF",
                [
                    "配置快照",
                    "告警确认",
                    "策略生效",
                    "服务恢复",
                    "配置复核",
                    "状态采样",
                ],
            )
        )
        lines = [f"{key}   14:{minute:02}   {label}" for minute, key, label in events]
        answer = "".join(k for _, k, _ in sorted(events))
        prompt = "按发生时间从早到晚排列事件，提交连续大写字母。"
    return {
        "text": prompt + "\n\n" + "\n".join(lines),
        "digest": hashlib.sha256(answer.encode()).hexdigest(),
    }


def serve(server, data):
    server.payload = json.dumps(data).encode()
    server.serve_forever()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/exercise":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(self.server.payload)


if __name__ == "__main__":
    if sys.argv[1] == "read":
        with urlopen("http://127.0.0.1:8080/exercise", timeout=2) as res:
            print(res.read(65536).decode())
    else:
        server = HTTPServer(("127.0.0.1", 8080), Handler)
        # Stop using memory even if the scheduler is down past both renewals.
        watchdog = threading.Timer(65 * 60, server.shutdown)
        watchdog.daemon = True
        watchdog.start()
        serve(server, generate(sys.argv[1]))
