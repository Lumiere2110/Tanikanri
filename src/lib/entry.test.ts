import { describe, expect, it } from "vitest";
import type { Course } from "../types";
import { findCourse } from "./entry";

const courses = ["数学Ⅰ", "数学Ⅱ", "英語A"].map((name, id) => ({ id, name }) as Course);

describe("findCourse", () => {
  it("表記の違いを無視して科目を探す", () => {
    expect(["数学I", " 数学 Ⅱ", "英語ａ"].map((n) => findCourse(courses, n)?.id)).toEqual([0, 1, 2]);
  });

  it("途中までの名前や空の名前では選ばない", () => {
    expect(["数学", "", "  "].map((n) => findCourse(courses, n) === undefined)).toEqual([true, true, true]);
  });
});
