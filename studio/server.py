"""ACE Music Studio: a small local web server for the studio page.

It serves the page in ./web and passes every /api/... request on to the ACE Music
service (the `acemusic` program), which holds the models. Only this computer can reach it.
"""
import http.client
import http.server
import json
import os
import socketserver
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"
HOST = "127.0.0.1"
PORT = int(os.environ.get("STUDIO_PORT", "7870"))
SERVICE_PORTS = range(23765, 23785)
_service_port = None


def service_port():
    """The port the ACE Music service answers on (it takes the first free one from 23765)."""
    global _service_port
    ports = [_service_port] if _service_port else []
    ports += [p for p in SERVICE_PORTS if p != _service_port]
    for port in ports:
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=0.5)
            conn.request("GET", "/api/identity")
            reply = conn.getresponse()
            body = reply.read()
            conn.close()
            if reply.status == 200 and json.loads(body).get("service") == "acemusic":
                _service_port = port
                return port
        except (OSError, ValueError):
            continue
    _service_port = None
    return None


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, fmt, *args):  # keep the terminal quiet
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/api/") or self.path.startswith("/examples.json"):
            return self.proxy()
        if self.path == "/studio/status":
            return self.reply_json({"service_port": service_port()})
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self.proxy()
        self.send_error(404)

    def reply_json(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def proxy(self):
        # Only requests from this page: refuse other sites' pages calling through us.
        origin = self.headers.get("Origin")
        if origin and origin not in (f"http://{HOST}:{PORT}", f"http://localhost:{PORT}"):
            return self.reply_json({"error": "refused"}, 403)
        port = service_port()
        if port is None:
            return self.reply_json({"error": "The ACE Music service is not running. Start it with ~/ACE-Music/start.sh"}, 503)
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {}
        for name in ("Content-Type", "X-Filename", "X-Workspace", "Range"):
            if self.headers.get(name):
                headers[name] = self.headers[name]
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
            conn.request(self.command, self.path, body=body, headers=headers)
            reply = conn.getresponse()
            self.send_response(reply.status)
            for name in ("Content-Type", "Content-Length", "Content-Disposition", "Content-Range", "Accept-Ranges"):
                value = reply.getheader(name)
                if value:
                    self.send_header(name, value)
            self.end_headers()
            while True:
                chunk = reply.read(64 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
            conn.close()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except OSError as error:
            try:
                self.reply_json({"error": f"Could not reach the ACE Music service: {error}"}, 502)
            except OSError:
                pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    server = Server((HOST, PORT), Handler)
    print(f"ACE Music Studio is open at http://{HOST}:{PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
