#!/usr/bin/env python3
"""Simple static server + host-side save endpoint for Starweb."""
import http.server
import os
import sys
import socketserver

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
BIND = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"
DIR = os.path.dirname(os.path.abspath(__file__))
SAVE_PATH = os.path.join(DIR, "save.json")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)

    def log_message(self, format, *args):
        # Keep logs quiet for periodic auto-saves
        if "/api/save" in str(args[0]):
            return
        super().log_message(format, *args)

    def do_GET(self):
        if self.path == "/api/save":
            if not os.path.exists(SAVE_PATH):
                self.send_response(404)
                self.end_headers()
                return
            with open(SAVE_PATH, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/save":
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            tmp = SAVE_PATH + ".tmp"
            with open(tmp, "wb") as f:
                f.write(body)
            os.replace(tmp, SAVE_PATH)
            self.send_response(204)
            self.end_headers()
            return
        self.send_response(405)
        self.end_headers()

    def do_DELETE(self):
        if self.path == "/api/save":
            if os.path.exists(SAVE_PATH):
                os.remove(SAVE_PATH)
            self.send_response(204)
            self.end_headers()
            return
        self.send_response(405)
        self.end_headers()


class ThreadingServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    print(f"Serving Starweb on http://{BIND}:{PORT} (auto-save -> {SAVE_PATH})")
    with ThreadingServer((BIND, PORT), Handler) as httpd:
        httpd.serve_forever()
