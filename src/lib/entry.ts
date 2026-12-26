import type { Course, Grade } from "../types";

/** 全角・半角、大文字・小文字、空白の違いを無視する（「数学I」と「数学Ⅰ」は同じ） */
export const normalizeName = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export function findCourse(courses: Course[], name: string): Course | undefined {
  const target = normalizeName(name);
  if (!target) return undefined;
  return courses.find((c) => c.name === name.trim()) ?? courses.find((c) => normalizeName(c.name) === target);
}

/** 点数に当てはまる評価。範囲外や整数でない点数なら undefined */
export function gradeForScore(grades: Grade[], score: number | null): Grade | undefined {
  if (score === null || !Number.isInteger(score) || score < 0 || score > 100) return undefined;
  return grades
    .filter((g) => g.min_score !== null && g.min_score <= score)
    .sort((a, b) => b.min_score! - a.min_score!)[0];
}

/** 「81〜90点」のような範囲の表示 */
export function scoreRange(grades: Grade[], grade: Grade): string {
  if (grade.min_score === null) return "";
  const above = grades.flatMap((g) => (g.min_score !== null && g.min_score > grade.min_score! ? g.min_score : []));
  return `${grade.min_score}〜${above.length ? Math.min(...above) - 1 : 100}点`;
}
