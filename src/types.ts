export type Kind = "required" | "elective_required" | "elective";
export type Status = "untaken" | "planned" | "enrolled" | "passed" | "failed" | "withdrawn";

export interface Category {
  id: number;
  name: string;
  required_credits: number;
  parent_id: number | null;
  /** 卒業単位に数える上限。null は上限なし */
  max_credits: number | null;
}

export interface Grade {
  id: number;
  name: string;
  /** null は GPA の計算に含めない */
  point: number | null;
  passing: boolean;
  /** この点数以上で付く評価。null は点数から決めない */
  min_score: number | null;
}

export interface Course {
  id: number;
  name: string;
  code: string;
  credits: number;
  category_id: number;
  kind: Kind;
  target_year: number | null;
  term: string;
  notes: string;
  prerequisite_ids: number[];
}

/** 未履修の科目には記録がない */
export interface CourseRecord {
  course_id: number;
  status: Exclude<Status, "untaken">;
  grade_id: number | null;
  year: number | null;
  term: string;
  earned_credits: number;
  /** 100点満点の点数（任意） */
  score: number | null;
}

export interface GoalRule {
  id: number;
  label: string;
  source: "total" | "category" | "courses";
  category_id: number | null;
  /** null は「対象の科目をすべて取得」 */
  min_credits: number | null;
  course_ids: number[];
}

/** 卒業以外の条件（卒業研究の履修条件など） */
export interface Goal {
  id: number;
  name: string;
  note: string;
  rules: GoalRule[];
}

export interface AppData {
  goals: Goal[];
  categories: Category[];
  grades: Grade[];
  courses: Course[];
  records: CourseRecord[];
}

export const KIND_LABELS: Record<Kind, string> = {
  required: "必修",
  elective_required: "選択必修",
  elective: "選択",
};

export const STATUS_LABELS: Record<Status, string> = {
  untaken: "未履修",
  planned: "履修予定",
  enrolled: "履修中",
  passed: "取得済み",
  failed: "不合格",
  withdrawn: "履修取消",
};

export const TERMS = ["前期", "後期", "通年", "集中"];
