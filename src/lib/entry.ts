import type { Course } from "../types";

/** 全角・半角、大文字・小文字、空白の違いを無視する（「数学I」と「数学Ⅰ」は同じ） */
export const normalizeName = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export function findCourse(courses: Course[], name: string): Course | undefined {
  const target = normalizeName(name);
  if (!target) return undefined;
  return courses.find((c) => c.name === name.trim()) ?? courses.find((c) => normalizeName(c.name) === target);
}
