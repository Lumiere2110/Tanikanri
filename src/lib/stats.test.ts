import { describe, expect, it } from "vitest";
import type { AppData, Course, CourseRecord } from "../types";
import { computeStats, percent } from "./stats";

const course = (id: number, changes: Partial<Course> = {}): Course => ({
  id, name: `科目${id}`, code: "", credits: 2, category_id: 1, kind: "elective",
  target_year: null, term: "", notes: "", prerequisite_ids: [], ...changes,
});
const record = (course_id: number, changes: Partial<CourseRecord> = {}): CourseRecord => ({
  course_id, status: "passed", grade_id: 1, year: 2026, term: "前期", earned_credits: 2, ...changes,
});
const data = (courses: Course[], records: CourseRecord[]): AppData => ({
  categories: [{ id: 1, name: "教養", required_credits: 4 }, { id: 2, name: "専門", required_credits: 6 }],
  grades: [
    { id: 1, name: "秀", point: 4, passing: true },
    { id: 2, name: "可", point: 1, passing: true },
    { id: 3, name: "不可", point: 0, passing: false },
    { id: 4, name: "認定", point: null, passing: true },
  ],
  courses, records,
});

describe("computeStats", () => {
  it("余った単位でほかの分類の不足を埋めない", () => {
    const s = computeStats(data([course(1, { credits: 8 })], [record(1, { earned_credits: 8 })]));
    expect([s.required, s.earned, s.remaining, s.rate]).toEqual([10, 8, 6, 0.4]);
  });

  it("履修中は取得済みに含めない", () => {
    const s = computeStats(data([course(1)], [record(1, { status: "enrolled", grade_id: null, earned_credits: 0 })]));
    expect([s.earned, s.enrolled, s.remaining]).toEqual([0, 2, 10]);
  });

  it("GPAは単位数で重みづけし、不合格を含め、対象外の評価を除く", () => {
    const s = computeStats(data(
      [course(1, { credits: 4 }), course(2), course(3), course(4)],
      [record(1, { earned_credits: 4 }), record(2, { grade_id: 2 }),
        record(3, { status: "failed", grade_id: 3, earned_credits: 0 }), record(4, { grade_id: 4 })],
    ));
    expect(s.gpa).toBe((4 * 4 + 1 * 2) / 8);
  });

  it("成績や必要単位数がなければ null", () => {
    const empty = data([], []);
    empty.categories = [];
    const s = computeStats(empty);
    expect([s.gpa, s.rate]).toEqual([null, null]);
  });

  it("必修のうち取得済み以外を未取得とする", () => {
    const s = computeStats(data(
      [course(1, { kind: "required" }), course(2, { kind: "required" }), course(3)],
      [record(1)],
    ));
    expect(s.missingRequired.map((c) => c.id)).toEqual([2]);
  });

  it("達成前に100%と表示しない", () => {
    expect(percent(0.999)).toBe(99);
    expect(percent(0.29)).toBe(29);
    expect(percent(1)).toBe(100);
  });
});
