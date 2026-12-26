import copy
import http.client
import json
import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import app  # noqa: E402
import curriculum  # noqa: E402
import db  # noqa: E402

SAMPLE = Path(__file__).resolve().parent.parent / "samples" / "curriculum.example.json"

PASSWORD = "test-password"


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        (root / "dist").mkdir()
        (root / "dist" / "index.html").write_text("<p>ok</p>", encoding="utf-8")
        (root / "secret.json").write_text("{}", encoding="utf-8")
        self.db_path = root / "data" / "t.db"
        self.start()
        self.addCleanup(self.stop)
        self.cookie = None

    def start(self):
        self.server = app.Server(("127.0.0.1", 0), self.db_path, Path(self.tmp.name) / "dist")
        self.thread = threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True)
        self.thread.start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def call(self, method, path, data=None, **headers):
        con = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=10)
        if self.cookie:
            headers["Cookie"] = self.cookie
        if data is not None:
            headers.setdefault("Content-Type", "application/json")
        con.request(method, path, None if data is None else json.dumps(data), headers)
        res = con.getresponse()
        raw = res.read()
        if res.getheader("Set-Cookie"):
            self.set_cookie = res.getheader("Set-Cookie")
            self.cookie = self.set_cookie.split(";")[0]
        con.close()
        is_json = "json" in res.getheader("Content-Type")
        return res.status, json.loads(raw) if is_json else raw

    def ok(self, *args):
        status, data = self.call(*args)
        self.assertEqual(status, 200, data)
        return data

    def setup_password(self):
        self.ok("POST", "/api/setup", {"password": PASSWORD})

    def course(self, **changes):
        return {"name": "線形代数", "code": "", "credits": 2, "category_id": 1, "kind": "required",
                "target_year": 1, "term": "前期", "notes": "", "prerequisite_ids": [], **changes}

    def passed(self, **changes):
        return {"status": "passed", "grade_id": 1, "year": 2026, "term": "前期", "earned_credits": 2, **changes}

    def test_login_required_everywhere(self):
        for method, path in [("GET", "state"), ("POST", "courses"), ("PUT", "records/1"), ("DELETE", "grades/1")]:
            self.assertEqual(self.call(method, "/api/" + path, {})[0], 401)

    def test_setup_login_logout(self):
        self.assertEqual(self.call("POST", "/api/setup", {"password": "short"})[0], 400)
        self.setup_password()
        self.assertIn("HttpOnly", self.set_cookie)
        self.assertIn("SameSite=Strict", self.set_cookie)
        self.assertEqual(self.call("POST", "/api/setup", {"password": PASSWORD})[0], 409)
        old = self.cookie
        self.ok("POST", "/api/logout", {})
        self.cookie = old
        self.assertEqual(self.call("GET", "/api/state")[0], 401)
        self.ok("POST", "/api/login", {"password": PASSWORD})
        self.ok("GET", "/api/state")

    def test_setup_only_from_this_pc(self):
        with mock.patch.object(app.Handler, "is_local", return_value=False):
            self.assertEqual(self.call("POST", "/api/setup", {"password": PASSWORD})[0], 403)

    def test_login_is_locked_after_failures(self):
        self.setup_password()
        for _ in range(app.MAX_FAILURES):
            self.assertEqual(self.call("POST", "/api/login", {"password": "wrong"})[0], 401)
        self.assertEqual(self.call("POST", "/api/login", {"password": PASSWORD})[0], 429)

    def test_password_not_stored_in_plain_text_and_reset(self):
        self.setup_password()
        self.assertNotIn(PASSWORD.encode(), self.db_path.read_bytes())
        app.reset_password(self.db_path)
        self.assertEqual(self.call("GET", "/api/state")[0], 401)
        self.assertFalse(self.ok("GET", "/api/session")["configured"])

    def test_foreign_host_and_origin_rejected(self):
        self.assertEqual(self.call("GET", "/api/session", Host="evil.example")[0], 403)
        self.assertEqual(self.call("POST", "/api/login", {}, Origin="http://evil.example")[0], 403)
        self.assertEqual(self.call("POST", "/api/login", {}, **{"Content-Type": "text/plain"})[0], 415)

    def test_static_files_stay_inside_dist(self):
        self.assertEqual(self.call("GET", "/"), (200, b"<p>ok</p>"))
        for path in ("/../secret.json", "/%2e%2e/secret.json", "/..%5csecret.json", "/%00", "/data/t.db"):
            self.assertEqual(self.call("GET", path)[0], 404, path)

    def test_data_survives_restart(self):
        self.setup_password()
        cid = self.ok("POST", "/api/courses", self.course())["id"]
        self.ok("PUT", f"/api/records/{cid}", self.passed())
        before = self.ok("GET", "/api/state")
        self.stop()
        self.start()
        self.assertEqual(self.ok("GET", "/api/state"), before)
        self.assertEqual(before["records"][0]["earned_credits"], 2)

    def test_course_edit_delete_and_prerequisites(self):
        self.setup_password()
        a = self.ok("POST", "/api/courses", self.course())["id"]
        b = self.ok("POST", "/api/courses", self.course(name="解析", prerequisite_ids=[a]))["id"]
        self.assertEqual(self.call("PUT", f"/api/courses/{a}", self.course(prerequisite_ids=[a]))[0], 400)
        self.ok("PUT", f"/api/courses/{a}", self.course(name="線形代数1"))
        self.ok("PUT", f"/api/records/{a}", self.passed())
        self.ok("DELETE", f"/api/courses/{a}")
        state = self.ok("GET", "/api/state")
        self.assertEqual([c["id"] for c in state["courses"]], [b])
        self.assertEqual(state["courses"][0]["prerequisite_ids"], [])
        self.assertEqual(state["records"], [])

    def test_invalid_input_changes_nothing(self):
        self.setup_password()
        bad = [{"name": " "}, {"credits": -1}, {"credits": "2"}, {"credits": True}, {"credits": float("nan")},
               {"category_id": 99}, {"kind": "x"}, {"target_year": 0}, {"prerequisite_ids": [99]}]
        for change in bad:
            self.assertEqual(self.call("POST", "/api/courses", self.course(**change))[0], 400, change)
        self.assertEqual(self.ok("GET", "/api/state")["courses"], [])

    def test_record_rules(self):
        self.setup_password()
        cid = self.ok("POST", "/api/courses", self.course())["id"]
        url = f"/api/records/{cid}"
        for change in ({"grade_id": None}, {"grade_id": 5}, {"year": None}, {"term": ""}, {"earned_credits": None}):
            self.assertEqual(self.call("PUT", url, self.passed(**change))[0], 400, change)
        self.assertEqual(self.call("PUT", url, self.passed(score=101))[0], 400)
        self.ok("PUT", url, self.passed(score=95))
        self.assertEqual(self.ok("GET", "/api/state")["records"][0]["score"], 95)
        self.ok("PUT", url, {"status": "enrolled", "grade_id": 1, "earned_credits": 2, "score": 95})
        self.assertIsNone(self.ok("GET", "/api/state")["records"][0]["score"])
        record = self.ok("GET", "/api/state")["records"][0]
        self.assertEqual((record["grade_id"], record["earned_credits"]), (None, 0))
        self.ok("PUT", url, {"status": "failed", "grade_id": 5})
        self.ok("PUT", url, {"status": "untaken"})
        self.assertEqual(self.ok("GET", "/api/state")["records"], [])

    def test_new_course_and_record_are_saved_together(self):
        self.setup_password()
        self.assertEqual(self.call("POST", "/api/records", {"course": self.course(), "record": self.passed(grade_id=None)})[0], 400)
        self.assertEqual(self.call("POST", "/api/records", {"course": 1})[0], 400)
        self.assertEqual(self.ok("GET", "/api/state")["courses"], [])
        cid = self.ok("POST", "/api/records", {"course": self.course(), "record": self.passed()})["id"]
        state = self.ok("GET", "/api/state")
        self.assertEqual((state["courses"][0]["id"], state["records"][0]["course_id"]), (cid, cid))

    def test_in_use_and_duplicate(self):
        self.setup_password()
        cid = self.ok("POST", "/api/courses", self.course())["id"]
        self.ok("PUT", f"/api/records/{cid}", self.passed())
        self.assertEqual(self.call("DELETE", "/api/categories/1")[0], 409)
        self.assertEqual(self.call("DELETE", "/api/grades/1")[0], 409)
        self.assertEqual(self.call("PUT", "/api/grades/1", {"name": "秀", "point": 4, "passing": False})[0], 409)
        self.assertEqual(self.call("POST", "/api/categories", {"name": "教養科目", "required_credits": 1})[0], 409)
        self.ok("DELETE", "/api/categories/2")
        self.assertEqual(self.call("DELETE", "/api/categories/2")[0], 404)

    def test_category_tree(self):
        self.setup_password()
        body = {"name": "語学", "required_credits": 2, "parent_id": 1, "max_credits": 4}
        child = self.ok("POST", "/api/categories", body)["id"]
        loop = {"name": "教養科目", "required_credits": 0, "parent_id": child}
        self.assertEqual(self.call("PUT", "/api/categories/1", loop)[0], 400)
        self.assertEqual(self.call("PUT", "/api/categories/1", {**loop, "parent_id": 1})[0], 400)
        self.assertEqual(self.call("DELETE", "/api/categories/1")[0], 409)

    def test_import_twice_keeps_records(self):
        self.setup_password()
        self.assertIn("科目6件", curriculum.load_file(self.db_path, SAMPLE))
        state = self.ok("GET", "/api/state")
        self.assertNotIn("その他", [c["name"] for c in state["categories"]])
        course = state["courses"][0]
        self.assertEqual((course["target_year"], course["term"]), (1, "前期・後期"))
        self.assertIn("2年後期", course["notes"])
        self.assertEqual(len(state["goals"][0]["rules"][2]["course_ids"]), 2)
        self.ok("PUT", f"/api/records/{course['id']}", self.passed())
        before = self.ok("GET", "/api/state")
        curriculum.load_file(self.db_path, SAMPLE)
        after = self.ok("GET", "/api/state")
        for key in ("categories", "courses", "records"):
            self.assertEqual(after[key], before[key])
        self.assertTrue(list(self.db_path.parent.glob("backup-*.db")))

    def test_bad_import_changes_nothing(self):
        self.setup_password()
        before = self.ok("GET", "/api/state")
        good = json.loads(SAMPLE.read_text(encoding="utf-8"))
        def broken(change):
            data = copy.deepcopy(good)
            change(data)
            return data
        cases = [broken(lambda d: d["courses"][5].update(category="なし")),
                 broken(lambda d: d["courses"][5].update(offered=["前期"])),
                 broken(lambda d: d["courses"][5].pop("credits")),
                 broken(lambda d: d["goals"][0]["rules"][2].update(courses=["なし"])),
                 broken(lambda d: d["goals"][0]["rules"][0].pop("min_credits")), []]
        for data in cases:
            file = Path(self.tmp.name) / "bad.json"
            file.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaises(db.Invalid):
                curriculum.load_file(self.db_path, file)
        self.assertEqual(self.ok("GET", "/api/state"), before)

    def test_upgrade_from_first_version(self):
        path = Path(self.tmp.name) / "old.db"
        con = sqlite3.connect(path)
        con.executescript(db.SCHEMA_V1 + "INSERT INTO courses (name, credits, category_id, kind) VALUES ('旧', 2, 1, 'elective');")
        con.close()
        db.init(path)
        con = db.connect(path)
        state = db.state(con)
        con.close()
        self.assertEqual(state["courses"][0]["name"], "旧")
        self.assertIsNone(state["categories"][0]["parent_id"])
        self.assertEqual([(g["name"], g["min_score"], g["passing"]) for g in state["grades"]], [
            ("S", 91, True), ("A", 81, True), ("B", 71, True), ("C", 60, True), ("D", 0, False), ("認定", None, True)])


if __name__ == "__main__":
    unittest.main()
