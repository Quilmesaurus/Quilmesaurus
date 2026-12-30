#!/usr/bin/env python3
"""Stores the "LANraragi mods" settings in one JSON file. Needs only Python 3."""
import hmac, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = os.environ.get("SYNC_TOKEN", "")
PORT = int(os.environ.get("SYNC_PORT", "5556"))
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lrr_sync_data.json")
LOCK = threading.Lock()

def load():
    if not os.path.exists(FILE):
        return {"rev": 0, "data": None}
    with open(FILE, encoding="utf-8") as f:
        return json.load(f)

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body):
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self):
        ok = hmac.compare_digest(self.headers.get("X-Token", "").encode(), TOKEN.encode())
        if not ok:
            self.reply(401, {"error": "wrong token"})
        return ok

    def do_GET(self):
        if self.allowed():
            with LOCK:
                self.reply(200, load())

    def do_PUT(self):
        if not self.allowed():
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1_000_000:
                raise ValueError("bad size")
            body = json.loads(self.rfile.read(size))
            rev, data = body["rev"], body["data"]
            if not isinstance(data, dict):
                raise ValueError("bad data")
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "bad request"})
        with LOCK:
            current = load()
            if rev != current["rev"]:  # someone else saved first
                return self.reply(409, current)
            if os.path.exists(FILE):
                os.replace(FILE, FILE + ".bak")  # previous version
            saved = {"rev": rev + 1, "data": data}
            with open(FILE, "w", encoding="utf-8") as f:
                json.dump(saved, f, indent=2)
            self.reply(200, saved)

if __name__ == "__main__":
    if not TOKEN:
        sys.exit("Set the SYNC_TOKEN environment variable to a password of your choice.")
    print(f"Listening on port {PORT}, saving to {FILE}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
