import json
from pathlib import Path
import tempfile
import unittest

from werkzeug.security import generate_password_hash

from server import ROOT, create_app, database


class MapServerTests(unittest.TestCase):
    origin = "http://127.0.0.1:8769"

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name)
        (self.path / "admin.json").write_text(json.dumps({
            "username": "test-admin",
            "verifier": generate_password_hash("test password only", method="scrypt:16384:8:1"),
        }))
        self.app = create_app(self.path, self.origin)
        self.client = self.app.test_client()

    def post(self, route, data, origin=None):
        return self.client.post("/api/" + route, json=data, base_url=self.origin,
                                headers={"Origin": origin or self.origin})

    def login(self):
        return self.post("login", {"username": "test-admin", "password": "test password only"})

    def snapshot(self, client=None):
        return (client or self.client).get("/api/map", base_url=self.origin).json

    def test_public_view_can_read_but_cannot_write(self):
        initial = self.snapshot()
        self.assertFalse(initial["admin"])
        self.assertEqual(initial["graph"], json.loads((ROOT / "seed-graph.json").read_text()))
        for route in ("map", "undo"):
            self.assertEqual(self.post(route, initial).status_code, 401)
        for name in ("/admin.json", "/graph.sqlite3", "/.git/config", "/SRM-brief.html"):
            self.assertEqual(self.client.get(name, base_url=self.origin).status_code, 404)

    def test_login_origin_and_logout(self):
        self.assertEqual(self.post("login", {"username": "test-admin", "password": "wrong"}).status_code, 401)
        login = self.login()
        self.assertEqual(login.status_code, 200)
        self.assertIn("HttpOnly", login.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", login.headers["Set-Cookie"])
        self.assertEqual(self.post("map", login.json, "https://example.org").status_code, 403)
        self.assertTrue(self.snapshot()["admin"])
        self.assertEqual(self.post("logout", {}).status_code, 200)
        self.assertFalse(self.snapshot()["admin"])
        self.assertEqual(self.post("undo", login.json).status_code, 401)

    def test_edit_undo_conflict_and_history(self):
        initial = self.login().json
        graph = initial["graph"]
        original_tags = graph["nodes"][0]["topics"].copy()
        graph["topics"].append({"id": "test-tag", "label": "Test tag"})
        graph["nodes"][0]["topics"].append("test-tag")
        change = self.post("map", {"graph": graph, "revision": initial["revision"]})
        self.assertEqual(change.status_code, 200)
        self.assertTrue(change.json["canUndo"])
        self.assertEqual(self.snapshot(self.app.test_client())["graph"], graph)
        stale = self.post("map", initial)
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.json["revision"], change.json["revision"])
        bad = self.snapshot()
        bad["graph"]["nodes"][0]["topics"] = ["unknown-tag"]
        self.assertEqual(self.post("map", bad).status_code, 422)
        undone = self.post("undo", {"revision": change.json["revision"]})
        self.assertFalse(undone.json["canUndo"])
        self.assertEqual(undone.json["graph"]["nodes"][0]["topics"], original_tags)
        with database(self.path / "graph.sqlite3") as connection:
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM revisions").fetchone()[0], 3)

    def test_migrate_existing_records_without_losing_edits_or_undo(self):
        initial = self.login().json
        graph = initial["graph"]
        aura = next(node for node in graph["nodes"] if node["id"] == "aura")
        aura["title"] = "Aura with a local edit"
        aura.pop("launchYear")
        edited = self.post("map", {"graph": graph, "revision": initial["revision"]})
        self.assertEqual(edited.status_code, 200)
        with database(self.path / "graph.sqlite3") as connection:
            connection.execute("PRAGMA user_version = 0")
        upgraded = create_app(self.path, self.origin)
        with database(self.path / "graph.sqlite3") as connection:
            saved = [json.loads(row["graph"]) for row in connection.execute("SELECT graph FROM revisions ORDER BY id")]
        self.assertEqual(len(saved), 2)
        self.assertEqual(saved[1]["nodes"], upgraded.test_client().get("/api/map", base_url=self.origin).json["graph"]["nodes"])
        aura = next(node for node in saved[1]["nodes"] if node["id"] == "aura")
        self.assertEqual((aura["title"], aura["launchYear"]), ("Aura with a local edit", 2004))
        self.assertTrue(self.snapshot()["canUndo"])

    def test_publication_year_and_dataset_update_validation(self):
        initial = self.login().json
        dataset = next(node for node in initial["graph"]["nodes"] if node["id"] == "gridrad")
        dataset.update(lastUpdated="2024-02-30", plannedUpdates=False)
        dataset["papers"].append(["", "Test paper", "https://example.org/paper", 2024])
        self.assertEqual(self.post("map", initial).status_code, 422)
        dataset["lastUpdated"] = "2024-02-29"
        self.assertEqual(self.post("map", initial).status_code, 200)


if __name__ == "__main__":
    unittest.main()
