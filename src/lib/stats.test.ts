import { describe, expect, it } from "vitest";
import type { AppData, Category, Course, CourseRecord } from "../types";
import { computeStats, evaluateGoal, percent } from "./stats";

const course = (id: number, changes: Partial<Course> = {}): Course => ({
  id, name: `科目${id}`, code: "", credits: 2, category_id: 1, kind: "elective",
  target_year: null, term: "", notes: "", prerequisite_ids: [], ...changes,
});
const record = (course_id: number, changes: Partial<CourseRecord> = {}): CourseRecord => ({
  course_id, status: "passed", grade_id: 1, year: 2026, term: "前期", earned_credits: 2, score: null, ...changes,
});
const category = (id: number, name: string, required_credits: number, changes: Partial<Category> = {}): Category =>
  ({ id, name, required_credits, parent_id: null, max_credits: null, ...changes });
const data = (courses: Course[], records: CourseRecord[]): AppData => ({
  categories: [category(1, "教養", 4), category(2, "専門", 6)],
  goals: [],
  grades: [
    { id: 1, name: "秀", point: 4, passing: true, min_score: null },
    { id: 2, name: "可", point: 1, passing: true, min_score: null },
    { id: 3, name: "不可", point: 0, passing: false, min_score: null },
    { id: 4, name: "認定", point: null, passing: true, min_score: null },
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

  it("小計・下位の分類・必修の不足のうち、必要な最小の単位数を出す", () => {
    const d = data([course(1, { category_id: 3 }), course(2, { category_id: 4, kind: "required" })], []);
    d.categories = [category(1, "教養", 7), category(3, "人文", 2, { parent_id: 1 }), category(4, "語学", 3, { parent_id: 1 })];
    expect(computeStats(d).remaining).toBe(7);
    // 人文だけで小計を満たしても、語学の不足は残る
    d.records = [record(1, { earned_credits: 8 })];
    const s = computeStats(d);
    expect([s.required, s.earned, s.remaining]).toEqual([7, 8, 3]);
    expect(s.categories.map((c) => c.category.id)).toEqual([1, 3, 4]);
    expect(s.categories.map((c) => c.ownRemaining)).toEqual([0, 0, 3]);
    expect(s.chart.map((c) => c.category.id)).toEqual([3, 4]);
  });

  it("上限を超えた単位は数えない", () => {
    const d = data([course(1, { category_id: 3 })], [record(1, { earned_credits: 6 })]);
    d.categories = [category(1, "専門", 10), category(3, "他学科", 0, { parent_id: 1, max_credits: 4 })];
    const s = computeStats(d);
    expect([s.earned, s.remaining]).toEqual([4, 6]);
  });

  it("履修条件を、合計・分類・科目ごとに判定する", () => {
    const d = data([course(1), course(2), course(3, { category_id: 2 })], [record(1), record(3)]);
    const rule = { id: 1, label: "", category_id: null, min_credits: null, course_ids: [] };
    const goal = { id: 1, name: "", note: "", rules: [
      { ...rule, source: "total" as const, min_credits: 4 },
      { ...rule, source: "category" as const, category_id: 2, min_credits: 3 },
      { ...rule, source: "courses" as const, course_ids: [1, 2] },
      { ...rule, source: "courses" as const, course_ids: [1, 2], min_credits: 2 },
    ] };
    const result = evaluateGoal(goal, d, computeStats(d));
    expect(result.rules.map((r) => r.met)).toEqual([true, false, false, true]);
    expect(result.rules[2].missing.map((c) => c.id)).toEqual([2]);
    expect(result.met).toBe(false);
  });

  it("達成前に100%と表示しない", () => {
    expect(percent(0.999)).toBe(99);
    expect(percent(0.29)).toBe(29);
    expect(percent(1)).toBe(100);
  });
});
