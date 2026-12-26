import type { AppData, Category, Course } from "../types";

export interface CategoryStats {
  category: Category;
  required: number;
  earned: number;
  enrolled: number;
  /** 必要単位数にあと何単位足りないか（履修中は含めない） */
  remaining: number;
}

export interface Stats {
  categories: CategoryStats[];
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

export function computeStats(data: AppData): Stats {
  const records = new Map(data.records.map((r) => [r.course_id, r]));
  const grades = new Map(data.grades.map((g) => [g.id, g]));

  const categories = data.categories.map((category): CategoryStats => {
    const courses = data.courses.filter((c) => c.category_id === category.id);
    const earned = sum(courses.map((c) => records.get(c.id)?.earned_credits ?? 0));
    const enrolled = sum(courses.filter((c) => records.get(c.id)?.status === "enrolled").map((c) => c.credits));
    const required = category.required_credits;
    return { category, required, earned, enrolled, remaining: Math.max(0, required - earned) };
  });

  const required = sum(categories.map((c) => c.required));
  // ある分類で余分に取った単位は、ほかの分類の不足を埋めない
  const remaining = sum(categories.map((c) => c.remaining));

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
    categories,
    required,
    earned: sum(categories.map((c) => c.earned)),
    enrolled: sum(categories.map((c) => c.enrolled)),
    remaining,
    rate: required > 0 ? (required - remaining) / required : null,
    gpa: gpaCredits > 0 ? points / gpaCredits : null,
    missingRequired: data.courses.filter((c) => c.kind === "required" && records.get(c.id)?.status !== "passed"),
  };
}

/** 達成前に 100% と表示しないよう切り捨てる */
export const percent = (rate: number) => Math.floor(rate * 100 + 1e-9);
