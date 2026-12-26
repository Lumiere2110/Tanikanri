import { describe, expect, it } from "vitest";
import type { Course, Grade } from "../types";
import { findCourse, gradeForScore, scoreRange } from "./entry";

const courses = ["数学Ⅰ", "数学Ⅱ", "英語A"].map((name, id) => ({ id, name }) as Course);

describe("findCourse", () => {
  it("表記の違いを無視して科目を探す", () => {
    expect(["数学I", " 数学 Ⅱ", "英語ａ"].map((n) => findCourse(courses, n)?.id)).toEqual([0, 1, 2]);
  });

  it("途中までの名前や空の名前では選ばない", () => {
    expect(["数学", "", "  "].map((n) => findCourse(courses, n) === undefined)).toEqual([true, true, true]);
  });
});

describe("点数と評価", () => {
  const grades: Grade[] = ([["S", 91], ["A", 81], ["B", 71], ["C", 60], ["D", 0], ["認定", null]] as const)
    .map(([name, min_score], id) => ({ id, name, min_score, point: null, passing: name !== "D" }));

  it("境目の点数で正しい評価になる", () => {
    const names = [100, 91, 90, 81, 80, 71, 70, 60, 59, 0].map((s) => gradeForScore(grades, s)?.name);
    expect(names).toEqual(["S", "S", "A", "A", "B", "B", "C", "C", "D", "D"]);
  });

  it("使えない点数では決めない", () => {
    expect([null, -1, 101, 80.5].map((s) => gradeForScore(grades, s) === undefined)).toEqual([true, true, true, true]);
  });

  it("範囲を表示する", () => {
    expect(grades.map((g) => scoreRange(grades, g))).toEqual(["91〜100点", "81〜90点", "71〜80点", "60〜70点", "0〜59点", ""]);
  });
});
