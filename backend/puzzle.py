"""Local HTTP service for reviewed puzzles. Runs inside one isolated container."""

import hashlib, json, os, secrets, socketserver, threading
from fractions import Fraction
from http.server import BaseHTTPRequestHandler

# Public-domain boards: grantm/sudoku-exchange-puzzle-bank, easy.txt rows 1-6.
BOARDS = [
    "050703060007000800000816000000030000005000100730040086906000204840572093000409000",
    "302401809001000300000000000040708010780502036000090000200609003900000008800070005",
    "000823001003000400070000052300960010000102000010038006830000040002000900600789000",
    "500700032100326000000000000020070058010803040890040070000000000000654001230009005",
    "760000053020080040005000900000000000040010070603000104100304009000000000006827300",
    "140000050700200000000300204200080400080090020006050001809001000000006007050000069",
]
# Numerical inputs from examples/ToT/game24/data/24.csv (maitrix-org/llm-reasoners).
HANDS = [
    [1, 1, 4, 6],
    [1, 1, 11, 11],
    [1, 1, 3, 8],
    [1, 1, 1, 8],
    [6, 6, 6, 6],
    [1, 1, 2, 12],
    [1, 2, 2, 6],
    [1, 1, 10, 12],
    [2, 2, 10, 10],
    [1, 1, 1, 12],
    [1, 1, 2, 8],
    [1, 1, 4, 8],
    [1, 1, 5, 8],
    [4, 6, 11, 11],
    [1, 1, 3, 12],
]


def new(kind):
    if kind == "grid":
        return {"grid": secrets.choice(BOARDS)}
    if kind == "cards":
        return {"numbers": secrets.choice(HANDS)}
    if kind == "jugs":
        # Classic 12/7/5 one litre puzzle as seen in mety-solutions/milk.
        return {"capacity": [12, 7, 5], "target": 1}
    raise ValueError("unknown puzzle")


def valid(p, value):
    if "grid" in p:
        if not isinstance(value, str) or len(value) != 81:
            return False
        if any(a != "0" and a != b for a, b in zip(p["grid"], value)):
            return False
        rows = [value[i : i + 9] for i in range(0, 81, 9)]
        boxes = [
            value[i : i + 3] + value[i + 9 : i + 12] + value[i + 18 : i + 21]
            for i in (0, 3, 6, 27, 30, 33, 54, 57, 60)
        ]
        return all(
            set(unit) == set("123456789") for unit in [*rows, *zip(*rows), *boxes]
        )
    if not isinstance(value, list) or len(value) > 60:
        return False
    if "numbers" in p:
        if len(value) != 3:
            return False
        nums = list(map(Fraction, p["numbers"]))
        for move in value:
            if not isinstance(move, list) or len(move) != 3:
                return False
            a, b, op = move
            if not indices(a, b, len(nums)) or op not in ("+", "-", "*", "/"):
                return False
            x, y = nums[a], nums[b]
            if op == "/" and not y:
                return False
            result = (
                x + y
                if op == "+"
                else x - y
                if op == "-"
                else x * y
                if op == "*"
                else x / y
            )
            nums = [n for i, n in enumerate(nums) if i not in (a, b)] + [result]
        return nums == [24]
    cap = p["capacity"]
    levels = [cap[0], 0, 0]
    for move in value:
        if not isinstance(move, list) or len(move) != 2:
            return False
        a, b = move
        if not indices(a, b, 3):
            return False
        n = min(levels[a], cap[b] - levels[b])
        if not n:
            return False
        levels[a] -= n
        levels[b] += n
    return p["target"] in levels


def indices(a, b, n):
    return type(a) == type(b) == int and 0 <= a < n and 0 <= b < n and a != b


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, obj):
        raw = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/exercise":
            self.reply(
                dict(
                    text="打开独立页面，完成解谜后提交 Flag。",
                    digest=hashlib.sha256(self.server.flag.encode()).hexdigest(),
                )
            )
        elif self.path == "/state":
            self.reply(self.server.problem)
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != "/check":
            return self.send_error(404)
        try:
            value = json.loads(
                self.rfile.read(min(4096, int(self.headers["Content-Length"])))
            )
            passed = valid(self.server.problem, value)
        except (TypeError, ValueError, RecursionError):
            passed = False
        self.reply({"flag": self.server.flag if passed else None})


def make_server(path, kind):
    server = socketserver.UnixStreamServer(path, Handler)
    server.problem = new(kind)
    server.flag = "CTF{" + secrets.token_hex(16) + "}"
    return server


if __name__ == "__main__":
    os.umask(0o077)
    with make_server("/socket/app.sock", os.environ["PUZZLE"]) as server:
        timer = threading.Timer(3900, server.shutdown)
        timer.daemon = True
        timer.start()
        server.serve_forever()
