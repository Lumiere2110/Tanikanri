"""SQLite のスキーマと読み書き。HTTP のことは知らない。"""
import math
import sqlite3
from pathlib import Path

KINDS = ("required", "elective_required", "elective")
STATUSES = ("planned", "enrolled", "passed", "failed", "withdrawn")  # 未履修は記録なし

SCHEMA_V1 = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  required_credits REAL NOT NULL DEFAULT 0 CHECK (required_credits >= 0)
);
CREATE TABLE grades (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  point REAL CHECK (point >= 0),           -- NULL は GPA 対象外
  passing INTEGER NOT NULL CHECK (passing IN (0, 1))
);
CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  credits REAL NOT NULL CHECK (credits >= 0),
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('required', 'elective_required', 'elective')),
  target_year INTEGER,
  term TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE prerequisites (
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  required_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (course_id, required_id),
  CHECK (course_id <> required_id)
);
CREATE TABLE records (
  course_id INTEGER PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('planned', 'enrolled', 'passed', 'failed', 'withdrawn')),
  grade_id INTEGER REFERENCES grades(id) ON DELETE RESTRICT,
  year INTEGER,
  term TEXT NOT NULL DEFAULT '',
  earned_credits REAL NOT NULL DEFAULT 0 CHECK (earned_credits >= 0)
);
INSERT INTO categories (name) VALUES ('教養科目'), ('専門基礎科目'), ('専門科目'), ('その他');
INSERT INTO grades (name, point, passing) VALUES
  ('秀', 4, 1), ('優', 3, 1), ('良', 2, 1), ('可', 1, 1), ('不可', 0, 0), ('認定', NULL, 1);
PRAGMA user_version = 1;
"""

# 分類の親子関係・算入上限と、卒業以外の履修条件
SCHEMA_V2 = """
ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id);
ALTER TABLE categories ADD COLUMN max_credits REAL CHECK (max_credits >= 0);
CREATE TABLE goals (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, note TEXT NOT NULL DEFAULT '');
CREATE TABLE goal_rules (
  id INTEGER PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('total', 'category', 'courses')),
  category_id INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  min_credits REAL CHECK (min_credits >= 0),  -- NULL は「すべての科目を取得」
  CHECK ((source = 'category') = (category_id IS NOT NULL)),
  CHECK (source = 'courses' OR min_credits IS NOT NULL)
);
CREATE TABLE goal_rule_courses (
  rule_id INTEGER NOT NULL REFERENCES goal_rules(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (rule_id, course_id)
);
PRAGMA user_version = 2;
"""

# 点数からの評価の自動判定。最初から入っている評価だけを S〜D にする
SCHEMA_V3 = """
ALTER TABLE grades ADD COLUMN min_score INTEGER CHECK (min_score BETWEEN 0 AND 100);
ALTER TABLE records ADD COLUMN score INTEGER CHECK (score BETWEEN 0 AND 100);
UPDATE OR IGNORE grades SET name = 'S', min_score = 91 WHERE name IN ('秀', 'S');
UPDATE OR IGNORE grades SET name = 'A', min_score = 81 WHERE name IN ('優', 'A');
UPDATE OR IGNORE grades SET name = 'B', min_score = 71 WHERE name IN ('良', 'B');
UPDATE OR IGNORE grades SET name = 'C', min_score = 60 WHERE name IN ('可', 'C');
UPDATE OR IGNORE grades SET name = 'D', min_score = 0 WHERE name IN ('不可', 'D');
PRAGMA user_version = 3;
"""

# 将来の変更はここに追加する（番号 = 適用後の user_version）
MIGRATIONS = {1: SCHEMA_V1, 2: SCHEMA_V2, 3: SCHEMA_V3}


class Invalid(Exception):
    """入力の誤り（HTTP 400）"""


class Conflict(Exception):
    """使用中・重複など（HTTP 409）"""


class NotFound(Exception):
    """対象がない（HTTP 404）"""


def connect(path):
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    con = connect(path)
    try:
        version = con.execute("PRAGMA user_version").fetchone()[0]
        if version > max(MIGRATIONS):
            raise RuntimeError("データベースがこのアプリより新しい版で作られています")
        for number in sorted(MIGRATIONS):
            if number > version:
                con.executescript("BEGIN;" + MIGRATIONS[number] + "COMMIT;")
    finally:
        con.close()


# ---- 入力チェック ----

def text(data, key, label, limit, required=False):
    value = data.get(key, "")
    if not isinstance(value, str):
        raise Invalid(f"{label}は文字で入力してください")
    value = value.strip()
    if required and not value:
        raise Invalid(f"{label}を入力してください")
    if len(value) > limit:
        raise Invalid(f"{label}は{limit}文字以内にしてください")
    return value


def number(data, key, label, high, optional=False):
    value = data.get(key)
    if value is None and optional:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) \
            or not math.isfinite(value) or not 0 <= value <= high:
        raise Invalid(f"{label}は0〜{high}の数値にしてください")
    return value


def integer(data, key, label, low, high):
    value = data.get(key)
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise Invalid(f"{label}は{low}〜{high}の整数にしてください")
    return value


def exists(con, table, row_id):
    return isinstance(row_id, int) and not isinstance(row_id, bool) and \
        con.execute(f"SELECT 1 FROM {table} WHERE id = ?", (row_id,)).fetchone() is not None


def _write(con, table, row_id, values):
    """row_id が None なら追加、それ以外は更新。ID を返す。"""
    names = list(values)
    try:
        if row_id is None:
            marks = ", ".join("?" * len(names))
            return con.execute(f"INSERT INTO {table} ({', '.join(names)}) VALUES ({marks})",
                               tuple(values.values())).lastrowid
        sets = ", ".join(f"{n} = ?" for n in names)
        cur = con.execute(f"UPDATE {table} SET {sets} WHERE id = ?", (*values.values(), row_id))
    except sqlite3.IntegrityError as e:
        if "UNIQUE" in str(e):
            raise Conflict("同じ名前がすでにあります") from None
        raise
    if cur.rowcount == 0:
        raise NotFound("対象が見つかりません")
    return row_id


# ---- 操作 ----

def state(con):
    def rows(sql):
        return [dict(r) for r in con.execute(sql)]

    # 途中で書き込みが入っても、全体が同じ時点の内容になるようにする
    con.execute("BEGIN")
    try:
        courses = rows("SELECT * FROM courses ORDER BY id")
        by_id = {c["id"]: c for c in courses}
        for c in courses:
            c["prerequisite_ids"] = []
        for r in con.execute("SELECT * FROM prerequisites ORDER BY required_id"):
            by_id[r["course_id"]]["prerequisite_ids"].append(r["required_id"])
        grades = rows("SELECT * FROM grades ORDER BY id")
        for g in grades:
            g["passing"] = bool(g["passing"])
        goals = rows("SELECT * FROM goals ORDER BY id")
        rules = rows("SELECT * FROM goal_rules ORDER BY id")
        for rule in rules:
            rule["course_ids"] = [r[0] for r in con.execute(
                "SELECT course_id FROM goal_rule_courses WHERE rule_id = ? ORDER BY course_id", (rule["id"],))]
        for goal in goals:
            goal["rules"] = [r for r in rules if r["goal_id"] == goal["id"]]
        return {"goals": goals, "categories": rows("SELECT * FROM categories ORDER BY id"), "grades": grades,
                "courses": courses, "records": rows("SELECT * FROM records ORDER BY course_id")}
    finally:
        con.rollback()


def save_category(con, row_id, data):
    parent = data.get("parent_id")
    if parent is not None:
        if not exists(con, "categories", parent):
            raise Invalid("上位の分類が正しくありません")
        ancestor = parent
        while ancestor is not None:
            if ancestor == row_id:
                raise Invalid("自分自身や下位の分類を、上位の分類にはできません")
            ancestor = con.execute("SELECT parent_id FROM categories WHERE id = ?", (ancestor,)).fetchone()[0]
    return _write(con, "categories", row_id, {
        "name": text(data, "name", "分類名", 50, required=True),
        "required_credits": number(data, "required_credits", "必要単位数", 999),
        "parent_id": parent,
        "max_credits": number(data, "max_credits", "算入する上限", 999, optional=True)})


def save_grade(con, row_id, data):
    passing = data.get("passing")
    if not isinstance(passing, bool):
        raise Invalid("合格・不合格を選んでください")
    if row_id is not None:
        old = con.execute("SELECT passing FROM grades WHERE id = ?", (row_id,)).fetchone()
        used = con.execute("SELECT 1 FROM records WHERE grade_id = ?", (row_id,)).fetchone()
        if old and used and bool(old["passing"]) != passing:
            raise Conflict("使用中の評価は、合格・不合格を変更できません")
    return _write(con, "grades", row_id, {
        "name": text(data, "name", "評価名", 20, required=True),
        "point": number(data, "point", "GPAの点数", 100, optional=True),
        "min_score": integer(data, "min_score", "点数の下限", 0, 100),
        "passing": int(passing)})


def save_course(con, row_id, data):
    if not exists(con, "categories", data.get("category_id")):
        raise Invalid("科目分類を選んでください")
    if data.get("kind") not in KINDS:
        raise Invalid("必修・選択の区分を選んでください")
    required = data.get("prerequisite_ids", [])
    if not isinstance(required, list) or not all(exists(con, "courses", i) for i in required):
        raise Invalid("前提科目が正しくありません")
    if row_id in required:
        raise Invalid("自分自身は前提科目にできません")
    row_id = _write(con, "courses", row_id, {
        "name": text(data, "name", "科目名", 100, required=True),
        "code": text(data, "code", "科目コード", 50),
        "credits": number(data, "credits", "単位数", 99),
        "category_id": data["category_id"],
        "kind": data["kind"],
        "target_year": integer(data, "target_year", "対象学年", 1, 9),
        "term": text(data, "term", "開講学期", 20),
        "notes": text(data, "notes", "備考", 2000)})
    con.execute("DELETE FROM prerequisites WHERE course_id = ?", (row_id,))
    con.executemany("INSERT INTO prerequisites VALUES (?, ?)", [(row_id, i) for i in set(required)])
    return row_id


def save_record(con, course_id, data):
    if not exists(con, "courses", course_id):
        raise NotFound("科目が見つかりません")
    status = data.get("status")
    if status == "untaken":
        con.execute("DELETE FROM records WHERE course_id = ?", (course_id,))
        return course_id
    if status not in STATUSES:
        raise Invalid("履修状況を選んでください")
    year = integer(data, "year", "年度", 1950, 2200)
    term = text(data, "term", "学期", 20)
    grade_id, earned, score = None, 0, None
    if status in ("passed", "failed"):
        score = integer(data, "score", "点数", 0, 100)
        grade_id = data.get("grade_id")
        if grade_id is not None:
            if not exists(con, "grades", grade_id):
                raise Invalid("成績評価が正しくありません")
            passing = con.execute("SELECT passing FROM grades WHERE id = ?", (grade_id,)).fetchone()[0]
            if bool(passing) != (status == "passed"):
                raise Invalid("履修状況と成績評価の合否が一致していません")
    if status == "passed":
        if grade_id is None or year is None or not term:
            raise Invalid("取得済みの場合は、成績評価・取得年度・取得学期を入力してください")
        earned = number(data, "earned_credits", "取得単位数", 99)
    con.execute("INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?, ?, ?)",
                (course_id, status, grade_id, year, term, earned, score))
    return course_id



def add_course_with_record(con, data):
    """一覧にない科目の追加と履修状況の登録を、まとめて行う（片方だけ残らない）"""
    course, record = data.get("course"), data.get("record")
    if not isinstance(course, dict) or not isinstance(record, dict):
        raise Invalid("データの形式が正しくありません")
    return save_record(con, save_course(con, None, course), record)


def delete(con, table, row_id):
    try:
        cur = con.execute(f"DELETE FROM {table} WHERE id = ?", (row_id,))
    except sqlite3.IntegrityError:
        raise Conflict("使用中のため削除できません") from None
    if cur.rowcount == 0:
        raise NotFound("対象が見つかりません")
