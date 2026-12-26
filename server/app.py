"""Tanikanri サーバー。Python 標準ライブラリだけで動く。

  python server/app.py                   このPCだけで使う
  python server/app.py --lan             同じWi-Fiのスマホからも使う
  python server/app.py --import 科目データ.json  科目と要件を取り込む
  python server/app.py --reset-password  パスワードを設定し直す（成績データは残る）
"""
import argparse
import hashlib
import hmac
import ipaddress
import json
import re
import secrets
import socket
import threading
import time
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

import curriculum
import db

ROOT = Path(__file__).resolve().parent.parent
SESSION_SECONDS = 30 * 24 * 3600
MAX_BODY = 100_000
MAX_FAILURES, LOCK_SECONDS = 5, 60
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
         ".json": "application/json", ".woff2": "font/woff2"}
SAVERS = {"categories": db.save_category, "grades": db.save_grade, "courses": db.save_course}


def hash_password(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def get_meta(con, key):
    row = con.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row and row["value"]


def reset_password(db_path):
    con = db.connect(db_path)
    with con:
        con.execute("DELETE FROM meta WHERE key = 'password'")
        con.execute("DELETE FROM sessions")
    con.close()


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # Windows では SO_REUSEADDR だと同じポートで二重に起動できてしまう
    allow_reuse_address = False

    def __init__(self, address, db_path, dist):
        db.init(db_path)
        self.db_path, self.dist = db_path, Path(dist).resolve()
        self.login_lock = threading.Lock()
        self.failures, self.locked_until = 0, 0.0
        super().__init__(address, Handler)


class Handler(BaseHTTPRequestHandler):
    server_version = "Tanikanri"
    sys_version = ""
    timeout = 30

    def do_GET(self):
        self.handle_request()

    do_POST = do_PUT = do_DELETE = do_GET

    def log_message(self, *args):
        pass

    def handle_request(self):
        self.cookie, self.body_read = None, False
        try:
            self.check_host()
            path = urlsplit(self.path).path
            if path.startswith("/api/"):
                con = db.connect(self.server.db_path)
                try:
                    with con:  # 例外が出たら全部取り消す
                        result = self.api(con, path[5:])
                finally:
                    con.close()
                self.reply(200, json.dumps(result, ensure_ascii=False).encode(), TYPES[".json"])
            elif self.command == "GET":
                self.static(path)
            else:
                raise HttpError(405, "この操作はできません")
        except HttpError as e:
            self.fail(e.status, e)
        except db.Invalid as e:
            self.fail(400, e)
        except db.NotFound as e:
            self.fail(404, e)
        except db.Conflict as e:
            self.fail(409, e)
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception as e:
            self.log_error_line(e)
            self.fail(500, "サーバーでエラーが起きました")

    def log_error_line(self, e):
        print(f"[エラー] {self.command} {urlsplit(self.path).path}: {type(e).__name__}: {e}", flush=True)

    def fail(self, status, message):
        # 本文を読まずに閉じると、返事が届く前に接続が切れることがある
        length = self.headers.get("Content-Length", "")
        if not self.body_read and length.isascii() and length.isdigit() and int(length) <= MAX_BODY:
            self.rfile.read(int(length))
        self.reply(status, json.dumps({"error": str(message)}, ensure_ascii=False).encode(), TYPES[".json"])

    def reply(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                         "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        if self.cookie:
            self.send_header("Set-Cookie", self.cookie)
        self.end_headers()
        self.wfile.write(body)

    # ---- 安全確認 ----

    def check_host(self):
        """IPアドレスか localhost 以外の名前での接続を断る（DNSリバインディング対策）"""
        host = self.headers.get("Host", "")
        try:
            name = urlsplit("//" + host).hostname or ""
            if name != "localhost":
                ipaddress.ip_address(name)
        except ValueError:
            raise HttpError(403, "IPアドレスか localhost で開いてください") from None
        origin = self.headers.get("Origin")
        if self.command != "GET" and origin and origin != "http://" + host:
            raise HttpError(403, "別のサイトからの操作はできません")

    def is_local(self):
        return ipaddress.ip_address(self.client_address[0]).is_loopback

    def token(self):
        try:
            morsel = SimpleCookie(self.headers.get("Cookie", "")).get("session")
        except CookieError:
            return None
        return morsel and morsel.value

    def logged_in(self, con):
        token = self.token()
        return bool(token) and con.execute(
            "SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?",
            (token_hash(token), int(time.time()))).fetchone() is not None

    def start_session(self, con):
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        con.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        con.execute("INSERT INTO sessions VALUES (?, ?)", (token_hash(token), now + SESSION_SECONDS))
        self.cookie = f"session={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={SESSION_SECONDS}"

    def body(self):
        if self.headers.get_content_type() != "application/json":
            raise HttpError(415, "JSONで送ってください")
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise HttpError(411, "データの長さが不明です") from None
        if not 0 <= length <= MAX_BODY:
            raise HttpError(413, "データが大きすぎます")
        try:
            self.body_read = True
            data = json.loads(self.rfile.read(length))
        except (ValueError, RecursionError):
            raise HttpError(400, "データの形式が正しくありません") from None
        if not isinstance(data, dict):
            raise HttpError(400, "データの形式が正しくありません")
        return data

    # ---- API ----

    def api(self, con, path):
        method = self.command
        if (method, path) == ("GET", "session"):
            return {"configured": get_meta(con, "password") is not None,
                    "authenticated": self.logged_in(con), "local": self.is_local()}
        if (method, path) == ("POST", "setup"):
            return self.create_password(con, self.body())
        if (method, path) == ("POST", "login"):
            return self.login(con, self.body())
        if not self.logged_in(con):
            raise HttpError(401, "ログインしてください")
        if (method, path) == ("POST", "logout"):
            con.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(self.token()),))
            self.cookie = "session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"
            return {}
        if (method, path) == ("GET", "state"):
            return db.state(con)

        match = re.fullmatch(r"(categories|grades|courses|records)(?:/([0-9]{1,15}))?", path)
        if not match:
            raise HttpError(404, "見つかりません")
        table, row_id = match[1], match[2] and int(match[2])
        if table == "records":
            if method == "POST" and row_id is None:
                return {"id": db.add_course_with_record(con, self.body())}
            if method == "PUT" and row_id is not None:
                return {"id": db.save_record(con, row_id, self.body())}
        elif (method == "POST" and row_id is None) or (method == "PUT" and row_id is not None):
            return {"id": SAVERS[table](con, row_id, self.body())}
        elif method == "DELETE" and row_id is not None:
            db.delete(con, table, row_id)
            return {}
        raise HttpError(405, "この操作はできません")

    def create_password(self, con, data):
        if not self.is_local():
            raise HttpError(403, "最初のパスワードは、サーバーを動かしているPCで設定してください")
        password = data.get("password")
        if not isinstance(password, str) or not 8 <= len(password) <= 200:
            raise HttpError(400, "パスワードは8文字以上にしてください")
        salt = secrets.token_bytes(16)
        cur = con.execute("INSERT OR IGNORE INTO meta VALUES ('password', ?)",
                          (salt.hex() + ":" + hash_password(password, salt),))
        if cur.rowcount == 0:
            raise HttpError(409, "パスワードは設定済みです")
        self.start_session(con)
        return {}

    def login(self, con, data):
        password, stored = data.get("password"), get_meta(con, "password")
        if stored is None:
            raise HttpError(409, "先にパスワードを設定してください")
        server = self.server
        with server.login_lock:  # 同時に何回も試せないよう、1件ずつ確認する
            if time.monotonic() < server.locked_until:
                raise HttpError(429, "失敗が続いたため、1分ほど待ってからやり直してください")
            salt, expected = stored.split(":")
            valid = isinstance(password, str) and len(password) <= 200 and \
                hmac.compare_digest(hash_password(password, bytes.fromhex(salt)), expected)
            if not valid:
                server.failures += 1
                if server.failures >= MAX_FAILURES:
                    server.failures, server.locked_until = 0, time.monotonic() + LOCK_SECONDS
                raise HttpError(401, "パスワードが違います")
            server.failures = 0
        self.start_session(con)
        return {}

    # ---- 画面ファイル ----

    def static(self, path):
        dist = self.server.dist
        try:
            target = (dist / unquote(path).lstrip("/")).resolve()
            if target == dist:
                target = dist / "index.html"
            if not target.is_relative_to(dist) or target.suffix not in TYPES or not target.is_file():
                raise HttpError(404, "見つかりません")
        except (ValueError, OSError):
            raise HttpError(404, "見つかりません") from None
        self.reply(200, target.read_bytes(), TYPES[target.suffix])


def lan_address():
    """外へは何も送らず、LAN 側のIPアドレスを調べる"""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
        except OSError:
            return None


def main():
    parser = argparse.ArgumentParser(description="Tanikanri サーバー")
    parser.add_argument("--lan", action="store_true", help="同じWi-Fiの端末からも接続できるようにする")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", default=str(ROOT / "data" / "tanikanri.db"))
    parser.add_argument("--dist", default=str(ROOT / "dist"))
    parser.add_argument("--reset-password", action="store_true")
    parser.add_argument("--import", dest="curriculum", metavar="ファイル", help="科目と卒業要件を取り込んで終了する")
    args = parser.parse_args()
    if args.curriculum:
        try:
            print(curriculum.load_file(args.db, args.curriculum))
        except (OSError, ValueError, db.Invalid, db.Conflict) as e:
            raise SystemExit(f"取り込めませんでした（データは変わっていません）: {e}")
        return
    if args.reset_password:
        db.init(args.db)
        reset_password(args.db)
        print("パスワードを消しました。サーバーを起動し、このPCで新しく設定してください。")
        return
    if not (Path(args.dist) / "index.html").is_file():
        raise SystemExit("画面のファイル（dist）がありません。README の「準備」を見てください。")
    try:
        server = Server(("0.0.0.0" if args.lan else "127.0.0.1", args.port), args.db, args.dist)
    except OSError as e:
        raise SystemExit(f"ポート {args.port} で起動できません（すでに起動中かもしれません）: {e}")
    print(f"このPC:  http://localhost:{args.port}")
    if args.lan and (address := lan_address()):
        print(f"スマホ:  http://{address}:{args.port}")
    print("終了するには Ctrl+C を押してください", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
