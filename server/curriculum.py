"""科目・卒業要件・履修条件を JSON からまとめて取り込む。

同じ名前の分類と科目は更新し、成績の記録は変えない。形式は samples/curriculum.example.json を参照。
"""
import json
import re
import sqlite3
import time
from contextlib import closing
from pathlib import Path

import db

DEFAULT_CATEGORIES = ("教養科目", "専門基礎科目", "専門科目", "その他")


def offering(course):
    """["2前", "3後"] のような配当から (対象学年, 学期, 説明) を作る"""
    slots = course.get("offered", [])
    if not slots or not all(isinstance(s, str) and re.fullmatch("[1-9][前後通]", s) for s in slots):
        raise db.Invalid(f"「{course.get('name')}」の offered が正しくありません")
    names = {"前": "前期", "後": "後期", "通": "通年"}
    terms = [names[k] for k in names if any(s[1] == k for s in slots)]
    note = "配当：" + "、".join(f"{s[0]}年{names[s[1]]}" for s in slots) if len(slots) > 1 else ""
    return min(int(s[0]) for s in slots), "・".join(terms), note


def lookup(ids, name, label):
    if name not in ids:
        raise db.Invalid(f"{label}「{name}」がありません")
    return ids[name]


def load(con, data):
    if not isinstance(data, dict):
        raise db.Invalid("ファイルの形式が正しくありません")
    try:
        return _load(con, data)
    except (KeyError, TypeError, AttributeError) as e:
        raise db.Invalid(f"ファイルの形式が正しくありません（{e}）") from None


def _load(con, data):
    def ids(table):
        return {r["name"]: r["id"] for r in con.execute(f"SELECT id, name FROM {table} ORDER BY id DESC")}

    categories = ids("categories")
    for item in data["categories"]:  # 上位の分類を先に書く
        parent = item.get("parent")
        categories[item["name"]] = db.save_category(con, categories.get(item["name"]), {
            **item, "parent_id": None if parent is None else lookup(categories, parent, "分類")})

    courses = ids("courses")
    for item in data["courses"]:
        year, term, note = offering(item)
        courses[item["name"]] = db.save_course(con, courses.get(item["name"]), {
            "name": item["name"], "code": item.get("code", ""), "credits": item["credits"], "kind": item["kind"],
            "category_id": lookup(categories, item["category"], "分類"), "target_year": year, "term": term,
            "notes": "\n".join(filter(None, [note, item.get("notes", "")])),
            "prerequisite_ids": [lookup(courses, n, "前提科目") for n in item.get("prerequisites", [])]})

    con.execute("DELETE FROM goals")
    for goal in data.get("goals", []):
        goal_id = con.execute("INSERT INTO goals (name, note) VALUES (?, ?)", (
            db.text(goal, "name", "条件名", 50, required=True), db.text(goal, "note", "説明", 500))).lastrowid
        for rule in goal["rules"]:
            source = "courses" if "courses" in rule else "category" if "category" in rule else "total"
            rule_id = con.execute(
                "INSERT INTO goal_rules (goal_id, label, source, category_id, min_credits) VALUES (?, ?, ?, ?, ?)",
                (goal_id, db.text(rule, "label", "条件の説明", 100, required=True), source,
                 lookup(categories, rule["category"], "分類") if source == "category" else None,
                 db.number(rule, "min_credits", "必要単位数", 999, optional=source == "courses"))).lastrowid
            con.executemany("INSERT INTO goal_rule_courses VALUES (?, ?)", [
                (rule_id, lookup(courses, n, "科目")) for n in rule.get("courses", [])])

    # 最初から入っている分類のうち、使われていないものだけ片づける
    given = {item["name"] for item in data["categories"]}
    for name in DEFAULT_CATEGORIES:
        if name not in given:
            con.execute("""DELETE FROM categories WHERE name = ? AND required_credits = 0
                AND NOT EXISTS (SELECT 1 FROM courses WHERE category_id = categories.id)
                AND NOT EXISTS (SELECT 1 FROM categories AS c WHERE c.parent_id = categories.id)""", (name,))
    return f"分類{len(given)}件、科目{len(data['courses'])}件、履修条件{len(data.get('goals', []))}件を取り込みました"


def load_file(db_path, file):
    data = json.loads(Path(file).read_text(encoding="utf-8"))
    backup = None
    if Path(db_path).exists():
        backup = Path(db_path).with_name(f"backup-{time.strftime('%Y%m%d-%H%M%S')}.db")
        with closing(sqlite3.connect(db_path)) as source, closing(sqlite3.connect(backup)) as target:
            source.backup(target)
    db.init(db_path)
    with closing(db.connect(db_path)) as con, con:
        message = load(con, data)
    return message + (f"\n取り込む前のデータ: {backup}" if backup else "")
