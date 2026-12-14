"""Loopback web server for the shared climate map."""

import argparse
from collections import deque
from contextlib import closing, contextmanager
from datetime import date
from getpass import getpass
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
from threading import Lock
import time
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, request, send_from_directory
from waitress import serve
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
PUBLIC = {
    "index.html", "styles.css", "map.js", "map-data.js", "seed-graph.json",
    "assets/earth-limb.webp", "assets/jakobshavn.webp",
}
MAX_BYTES = 2 * 1024 * 1024
SESSION_SECONDS = 8 * 60 * 60
COOKIE = "climate_admin"
NODE_TEXT = {
    "id": 80, "kind": 12, "title": 100, "subtitle": 75, "period": 400,
    "contributors": 400, "source": 400, "description": 2400, "measures": 2400,
    "status": 12, "lastUpdated": 10, "statusNote": 2400, "statusSource": 400,
}


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9-]{1,80}", value)


def valid_url(value):
    if not isinstance(value, str) or len(value) > 400 or any(char.isspace() for char in value):
        return False
    try:
        parsed = urlsplit(value)
        return parsed.scheme in {"https", "http"} and bool(parsed.hostname) and not parsed.username
    except ValueError:
        return False

LIFECYCLE_FIELDS = {"launchYear", "status", "lastUpdated", "plannedUpdates", "statusNote", "statusSource"}


def valid_year(value):
    return type(value) is int and 1000 <= value <= 9999


def valid_date(value):
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def valid_paper(value):
    return bool(valid_id(value)) or (
        isinstance(value, list) and len(value) in {3, 4} and
        all(isinstance(part, str) and len(part) <= 500 for part in value[:2]) and valid_url(value[2])
        and (len(value) == 3 or valid_year(value[3]))
    )


def valid_topic(topic):
    return (isinstance(topic, dict) and topic.keys() == {"id", "label"} and valid_id(topic["id"])
            and isinstance(topic["label"], str) and 0 < len(topic["label"].strip()) <= 64)


def valid_node(node, topic_ids):
    if not isinstance(node, dict) or not {"id", "kind", "title", "row", "topics"} <= node.keys():
        return False
    if node.keys() - NODE_TEXT.keys() - {"row", "topics", "papers", "launchYear", "plannedUpdates"}:
        return False
    for key, limit in NODE_TEXT.items():
        value = node.get(key, "")
        if not isinstance(value, str) or len(value) > limit:
            return False
    if (not valid_id(node["id"]) or not node["title"].strip() or
            node["kind"] not in {"platform", "method", "event", "dataset"} or
            type(node["row"]) is not int or not 0 <= node["row"] < 5000):
        return False
    tags = node["topics"]
    papers = node.get("papers", [])
    return (
        isinstance(tags, list) and all(isinstance(tag, str) and tag in topic_ids for tag in tags)
        and len(set(tags)) == len(tags) and isinstance(papers, list) and len(papers) <= 100
        and all(valid_paper(paper) for paper in papers)
        and all(not node.get(key) or valid_url(node[key]) for key in ("source", "statusSource"))
        and ("launchYear" not in node or valid_year(node["launchYear"]))
        and node.get("status", "") in {"", "active", "retired"}
        and (not node.get("lastUpdated") or valid_date(node["lastUpdated"]))
        and ("plannedUpdates" not in node or type(node["plannedUpdates"]) is bool)
    )


def valid_graph(graph):
    if not isinstance(graph, dict) or graph.keys() != {"topics", "nodes", "links"}:
        return False
    topics, nodes, links = (graph[key] for key in ("topics", "nodes", "links"))
    if not all(isinstance(group, list) for group in (topics, nodes, links)):
        return False
    if len(topics) > 60 or len(nodes) > 1500 or len(links) > 5000 or not all(map(valid_topic, topics)):
        return False
    topic_ids = {topic["id"] for topic in topics}
    if len(topic_ids) != len(topics) or len({topic["label"].strip().casefold() for topic in topics}) != len(topics):
        return False
    if not all(valid_node(node, topic_ids) for node in nodes):
        return False
    node_ids = {node["id"] for node in nodes}
    if len(node_ids) != len(nodes):
        return False
    directed = set()
    for link in links:
        if not isinstance(link, list) or len(link) not in {2, 3}:
            return False
        start, end = link[:2]
        if not all(isinstance(node, str) and node in node_ids for node in (start, end)):
            return False
        if start == end or (start, end) in directed or (len(link) == 3 and link[2] != "context"):
            return False
        directed.add((start, end))
    return True


@contextmanager
def database(path):
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.row_factory = sqlite3.Row
        yield connection


def write_private(path, content):
    with open(path, "x", encoding="utf-8", opener=lambda file, flags: os.open(file, flags, 0o600)) as output:
        output.write(content)


def configure_admin(state, username, destination):
    if (state / "admin.json").exists():
        raise SystemExit("An admin already exists in this state directory.")
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,64}", username):
        raise SystemExit("Use letters, numbers, dots, underscores or hyphens in the username.")
    if destination and destination.resolve().is_relative_to(ROOT):
        raise SystemExit("Choose a private password file outside the repository.")
    password = secrets.token_urlsafe(24) if destination else getpass("New admin password: ")
    if not destination and password != getpass("Repeat password: "):
        raise SystemExit("Passwords differ.")
    if not 12 <= len(password) <= 256:
        raise SystemExit("Use a password between 12 and 256 characters.")
    verifier = generate_password_hash(password, method="scrypt:131072:8:1")
    if destination:
        write_private(destination, f"Username: {username}\nPassword: {password}\n")
    write_private(state / "admin.json", json.dumps({"username": username, "verifier": verifier}))


def add_lifecycle_metadata(connection, seed):
    if connection.execute("PRAGMA user_version").fetchone()[0] >= 1:
        return
    seed_by_id = {node["id"]: node for node in seed["nodes"]}
    for row in connection.execute("SELECT id, graph FROM revisions").fetchall():
        graph = json.loads(row["graph"])
        for node in graph["nodes"]:
            example = seed_by_id.get(node["id"], {})
            if node["kind"] == example.get("kind"):
                for key in LIFECYCLE_FIELDS & example.keys():
                    node.setdefault(key, example[key])
        connection.execute("UPDATE revisions SET graph = ? WHERE id = ?",
                           (json.dumps(graph, ensure_ascii=False), row["id"]))
    connection.execute("PRAGMA user_version = 1")


def create_app(state, origin):
    url = urlsplit(origin)
    if (not url.hostname or url.username or url.path or url.query or url.fragment or
            (url.scheme != "https" and not (url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1"}))):
        raise ValueError("Use an HTTPS origin, or HTTP on localhost for the local preview.")
    origin = f"{url.scheme}://{url.netloc}"
    secure = url.scheme == "https"
    credentials = json.loads((state / "admin.json").read_text())
    path = state / "graph.sqlite3"
    with database(path) as connection:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS revisions (
                id INTEGER PRIMARY KEY, graph TEXT NOT NULL, previous INTEGER
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, expires INTEGER NOT NULL
            );
        """)
        seed = json.loads((ROOT / "seed-graph.json").read_text())
        if not valid_graph(seed):
            raise ValueError("The bundled graph is invalid.")
        connection.execute(
            "INSERT OR IGNORE INTO revisions (id, graph) VALUES (1, ?)", (json.dumps(seed),)
        )
        add_lifecycle_metadata(connection, seed)

    app = Flask(__name__, static_folder=None)
    app.config.update(TRUSTED_HOSTS=[url.hostname], MAX_CONTENT_LENGTH=MAX_BYTES)
    attempts = deque()
    login_lock = Lock()

    def current(connection):
        return connection.execute("SELECT * FROM revisions ORDER BY id DESC LIMIT 1").fetchone()

    def payload(row, admin):
        return {"graph": json.loads(row["graph"]), "revision": row["id"],
                "admin": admin, "canUndo": admin and row["previous"] is not None}

    def session_id():
        token = request.cookies.get(COOKIE, "")
        return sha256(token.encode()).hexdigest() if re.fullmatch(r"[\w-]{43}", token, re.ASCII) else ""

    def is_admin(connection):
        return connection.execute(
            "SELECT 1 FROM sessions WHERE token = ? AND expires > ?", (session_id(), time.time())
        ).fetchone() is not None

    def body():
        data = request.get_json()
        if not isinstance(data, dict):
            abort(400, "Expected a JSON object.")
        return data

    @app.before_request
    def require_origin():
        if request.method == "POST" and request.headers.get("Origin") != origin:
            abort(403, "The request must come from the site.")

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        if secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response

    @app.get("/")
    @app.get("/<path:asset>")
    def site(asset="index.html"):
        if asset not in PUBLIC:
            abort(404)
        return send_from_directory(ROOT, asset)

    @app.get("/api/map")
    def load():
        with database(path) as connection:
            return jsonify(payload(current(connection), is_admin(connection)))

    @app.post("/api/login")
    def login():
        data = body()
        username, password = data.get("username"), data.get("password")
        if not isinstance(username, str) or not isinstance(password, str) or len(password) > 256:
            abort(400, "Invalid credentials.")
        with login_lock:
            now = time.monotonic()
            while attempts and attempts[0] <= now - 60:
                attempts.popleft()
            if len(attempts) >= 6:
                abort(429, "Try again in a minute.")
            attempts.append(now)
            verified = check_password_hash(credentials["verifier"], password)
            if not verified or username != credentials["username"]:
                abort(401, "Incorrect username or password.")
            attempts.clear()

        token = secrets.token_urlsafe(32)
        with database(path) as connection:
            connection.execute("DELETE FROM sessions WHERE expires <= ? OR token = ?", (time.time(), session_id()))
            connection.execute("INSERT INTO sessions VALUES (?, ?)",
                               (sha256(token.encode()).hexdigest(), int(time.time()) + SESSION_SECONDS))
            response = jsonify(payload(current(connection), True))
        response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, secure=secure, httponly=True, samesite="Strict")
        return response

    @app.post("/api/logout")
    def logout():
        with database(path) as connection:
            connection.execute("DELETE FROM sessions WHERE token = ?", (session_id(),))
            response = jsonify(payload(current(connection), False))
        response.delete_cookie(COOKIE, secure=secure, httponly=True, samesite="Strict")
        return response

    @app.post("/api/map")
    @app.post("/api/undo")
    def update():
        with database(path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not is_admin(connection):
                abort(401, "Sign in to edit the map.")
            data = body()
            existing = current(connection)
            if type(data.get("revision")) is not int or data["revision"] != existing["id"]:
                return jsonify(payload(existing, True)), 409
            if request.path == "/api/undo":
                if existing["previous"] is None:
                    abort(400, "Nothing to undo.")
                earlier = connection.execute("SELECT * FROM revisions WHERE id = ?", (existing["previous"],)).fetchone()
                graph, previous = earlier["graph"], earlier["previous"]
            else:
                if not valid_graph(data.get("graph")):
                    abort(422, "The map contains invalid records, topics or connections.")
                if data["graph"] == json.loads(existing["graph"]):
                    return jsonify(payload(existing, True))
                graph = json.dumps(data["graph"], ensure_ascii=False, allow_nan=False)
                previous = existing["id"]
            connection.execute("INSERT INTO revisions (graph, previous) VALUES (?, ?)", (graph, previous))
            return jsonify(payload(current(connection), True))

    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state-dir", type=Path, required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init-admin")
    init.add_argument("--username", default="admin")
    init.add_argument("--generate-to", type=Path)
    run = commands.add_parser("serve")
    run.add_argument("--port", type=int, default=8769)
    run.add_argument("--origin")
    backup = commands.add_parser("backup")
    backup.add_argument("output", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    state = args.state_dir.expanduser().resolve()
    if state.is_relative_to(ROOT):
        raise SystemExit("The private state directory must be outside the repository.")
    state.mkdir(parents=True, mode=0o700, exist_ok=True)
    if args.command == "init-admin":
        configure_admin(state, args.username, args.generate_to)
    elif args.command == "backup":
        path = state / "graph.sqlite3"
        if not path.is_file():
            raise SystemExit("Start the server before making a backup.")
        with args.output.open("xb"):
            pass
        try:
            with database(path) as live, database(args.output) as copy:
                live.backup(copy)
        except Exception:
            args.output.unlink()
            raise
    else:
        origin = args.origin or f"http://127.0.0.1:{args.port}"
        serve(create_app(state, origin), host="127.0.0.1", port=args.port,
              max_request_body_size=MAX_BYTES, max_request_header_size=16 * 1024)


if __name__ == "__main__":
    main()
