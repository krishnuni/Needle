"""Run a loopback-only bridge to the public Ghan CSV form."""
import argparse
import csv
import io
import json
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

EXPORTER = "https://mainstream.ghan.nl/export.html"
PORT = 42681
ORIGINS = {"https://krishnuni.github.io", "http://127.0.0.1:8080", "http://localhost:8080"}
LOCK = threading.Lock()
EMPTY = b"uts,artist,track,album\r\n"


def validate_request(body, account):
    data = json.loads(body)
    user, since = data["user"], data["since"]
    if not isinstance(user, str) or user.casefold() != account.casefold():
        raise ValueError("Unexpected account")
    if type(since) is not int or not 1000000000 < since <= int(time.time()) + 300:
        raise ValueError("Invalid previous timestamp")
    return user, since


def checked_csv(blob, since):
    if len(blob) > 32_000_000:
        raise ValueError("Export too large")
    rows = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")), strict=True)
    if not {"uts", "artist", "track", "album"}.issubset(rows.fieldnames or []):
        raise ValueError("Unexpected CSV")
    for row in rows:
        if int(row["uts"]) < since or not row["artist"] or not row["track"]:
            raise ValueError("Unexpected export interval")
    return blob


def export(user, since):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as browser_tools:
        browser = browser_tools.chromium.launch()
        try:
            page = browser.new_page(accept_downloads=True)
            page.goto(EXPORTER, wait_until="domcontentloaded", timeout=25000)
            page.locator("#type").select_option("scrobbles")
            page.locator("#format").select_option("csv")
            page.locator("#user").fill(user)
            page.locator("#stamp").fill(str(since))
            downloads = []
            page.on("download", downloads.append)
            page.locator("#go").click()
            deadline = time.monotonic() + 125
            while not downloads:
                if time.monotonic() >= deadline:
                    raise TimeoutError("No export from Ghan")
                if page.get_by_text(re.compile(r"no (?:new )?(?:scrobbles|tracks|data) (?:were )?found", re.I)).first.is_visible():
                    return EMPTY
                page.wait_for_timeout(400)
            dl = downloads[0]
            if not dl.suggested_filename.lower().endswith(".csv") or dl.failure():
                raise ValueError("Missing CSV")
            return checked_csv(Path(dl.path()).read_bytes(), since)
        finally:
            browser.close()


class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        return (self.headers.get("Host") == f"127.0.0.1:{PORT}"
                and self.headers.get("Origin") in ORIGINS
                and self.path == "/scrobbles")

    def reply(self, status, payload=b""):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Vary", "Origin")
        if self.allowed():
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        if payload:
            self.wfile.write(payload)

    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)

    def do_POST(self):
        if not self.allowed() or self.headers.get_content_type() != "application/json":
            return self.reply(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 512:
                return self.reply(400)
            user, since = validate_request(self.rfile.read(length), self.server.account)
        except (ValueError, KeyError, TypeError):
            return self.reply(400)
        if not LOCK.acquire(False):
            return self.reply(429)
        try:
            payload = export(user, since)
        except Exception as exc:
            print("Export failed:", type(exc).__name__)
            return self.reply(502)
        finally:
            LOCK.release()
        self.reply(200, payload)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("username", help="Your public Last.fm username")
    account = parser.parse_args().username
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", account):
        parser.error("Invalid Last.fm username")
    with ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as server:
        server.account = account
        print("Needle is ready. Leave this window open for automatic updates.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
