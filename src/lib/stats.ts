import type { AppData, Category, Course, Goal, GoalRule } from "../types";

export interface CategoryStats {
  category: Category;
  depth: number;
  required: number;
  /** 下位の分類を含む、卒業単位に数える取得単位数 */
  earned: number;
  enrolled: number;
  /** 最低あと何単位必要か（履修中は含めない） */
  remaining: number;
  /** remaining のうち、下位の分類の不足では説明できない分 */
  ownRemaining: number;
}

export interface Stats {
  /** 上位の分類の直後に下位の分類が続く順 */
  categories: CategoryStats[];
  /** グラフ用。重なりのない分類だけ */
  chart: CategoryStats[];
  required: number;
  earned: number;
  enrolled: number;
  remaining: number;
  /** 0〜1。必要単位数が未設定なら null */
  rate: number | null;
  gpa: number | null;
  missingRequired: Course[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function flattenCategories(categories: Category[], parent: number | null = null, depth = 0): { category: Category; depth: number }[] {
  return categories
    .filter((c) => c.parent_id === parent)
    .flatMap((category) => [{ category, depth }, ...flattenCategories(categories, category.id, depth + 1)]);
}

export function computeStats(data: AppData): Stats {
  const records = new Map(data.records.map((r) => [r.course_id, r]));
  const grades = new Map(data.grades.map((g) => [g.id, g]));
  const passed = (c: Course) => records.get(c.id)?.status === "passed";
  const rows = new Map<number, CategoryStats>();

  function visit(category: Category, depth: number): CategoryStats {
    const children = data.categories.filter((c) => c.parent_id === category.id).map((c) => visit(c, depth + 1));
    const courses = data.courses.filter((c) => c.category_id === category.id);
    const limit = category.max_credits ?? Infinity;
    const required = category.required_credits;
    const earned = Math.min(limit,
      sum(courses.map((c) => records.get(c.id)?.earned_credits ?? 0)) + sum(children.map((c) => c.earned)));
    const enrolled = Math.min(limit - earned,
      sum(courses.filter((c) => records.get(c.id)?.status === "enrolled").map((c) => c.credits))
      + sum(children.map((c) => c.enrolled)));
    // 単位の合計が足りていても、必修や下位の分類の不足は残る
    const missing = sum(courses.filter((c) => c.kind === "required" && !passed(c)).map((c) => c.credits));
    const childRemaining = sum(children.map((c) => c.remaining));
    const remaining = Math.max(required - earned, missing + childRemaining);
    const row = { category, depth, required, earned, enrolled, remaining, ownRemaining: remaining - childRemaining };
    rows.set(category.id, row);
    return row;
  }

  const roots = data.categories.filter((c) => c.parent_id === null).map((c) => visit(c, 0));
  const required = sum(roots.map((c) => c.required));
  // ある分類で余分に取った単位は、ほかの分類の不足を埋めない
  const remaining = sum(roots.map((c) => c.remaining));

  let points = 0;
  let gpaCredits = 0;
  for (const course of data.courses) {
    const record = records.get(course.id);
    const grade = record?.grade_id != null ? grades.get(record.grade_id) : undefined;
    if (!record || !grade || grade.point === null) continue;
    const credits = record.status === "passed" ? record.earned_credits : course.credits;
    points += grade.point * credits;
    gpaCredits += credits;
  }

  return {
    categories: flattenCategories(data.categories).map((c) => rows.get(c.category.id)!),
    chart: roots.flatMap((root) => {
      const parts = [...rows.values()].filter((r) => r.category.parent_id === root.category.id && r.required > 0);
      return parts.length ? parts : [root];
    }),
    required,
    earned: sum(roots.map((c) => c.earned)),
    enrolled: sum(roots.map((c) => c.enrolled)),
    remaining,
    rate: required > 0 ? Math.max(0, required - remaining) / required : null,
    gpa: gpaCredits > 0 ? points / gpaCredits : null,
    missingRequired: data.courses.filter((c) => c.kind === "required" && !passed(c)),
  };
}

export interface RuleResult {
  rule: GoalRule;
  met: boolean;
  earned: number;
  /** すべて取得が必要な条件で、まだ取っていない科目 */
  missing: Course[];
}

export function evaluateGoal(goal: Goal, data: AppData, stats: Stats): { met: boolean; rules: RuleResult[] } {
  const records = new Map(data.records.map((r) => [r.course_id, r]));
  const rules = goal.rules.map((rule): RuleResult => {
    const courses = data.courses.filter((c) => rule.course_ids.includes(c.id));
    const earned = rule.source === "total" ? stats.earned
      : rule.source === "category" ? stats.categories.find((c) => c.category.id === rule.category_id)?.earned ?? 0
        : sum(courses.map((c) => records.get(c.id)?.earned_credits ?? 0));
    const missing = rule.min_credits === null ? courses.filter((c) => records.get(c.id)?.status !== "passed") : [];
    const met = rule.min_credits === null ? courses.length > 0 && missing.length === 0 : earned >= rule.min_credits;
    return { rule, met, earned, missing };
  });
  return { met: rules.length > 0 && rules.every((r) => r.met), rules };
}

/** 達成前に 100% と表示しないよう切り捨てる */
export const percent = (rate: number) => Math.floor(rate * 100 + 1e-9);
