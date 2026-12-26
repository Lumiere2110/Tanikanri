import { useState } from "react";
import type { PageProps } from "../App";
import { flattenCategories } from "../lib/stats";
import { KIND_LABELS, TERMS, type Course, type Kind } from "../types";
import { FormDialog, toNumber } from "./FormDialog";

export function CourseDialog({ data, mutate, course, onClose }: PageProps & { course: Course | null; onClose: () => void }) {
  const [form, setForm] = useState({
    name: course?.name ?? "",
    code: course?.code ?? "",
    credits: String(course?.credits ?? 2),
    category_id: String(course?.category_id ?? data.categories[0]?.id ?? ""),
    kind: course?.kind ?? ("elective" as Kind),
    target_year: String(course?.target_year ?? ""),
    term: course?.term ?? "",
    notes: course?.notes ?? "",
  });
  const [prerequisites, setPrerequisites] = useState(course?.prerequisite_ids ?? []);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });
  const others = data.courses.filter((c) => c.id !== course?.id);

  return (
    <FormDialog
      title={course ? "科目を編集" : "科目を追加"}
      onClose={onClose}
      onSave={() => mutate(course ? "PUT" : "POST", course ? `courses/${course.id}` : "courses", {
        ...form,
        credits: toNumber(form.credits),
        category_id: toNumber(form.category_id),
        target_year: toNumber(form.target_year),
        prerequisite_ids: prerequisites,
      })}
      onDelete={course ? () => mutate("DELETE", `courses/${course.id}`) : undefined}
      deleteMessage={`「${course?.name}」を削除しますか？ 履修状況と成績の記録も消え、元に戻せません。`}
    >
      <label>科目名<input required maxLength={100} value={form.name} onChange={set("name")} /></label>
      <div className="row">
        <label>単位数<input type="number" required min="0" max="99" step="0.5" value={form.credits} onChange={set("credits")} /></label>
        <label>科目コード（任意）<input maxLength={50} value={form.code} onChange={set("code")} /></label>
      </div>
      <div className="row">
        <label>
          科目分類
          <select required value={form.category_id} onChange={set("category_id")}>
            {flattenCategories(data.categories).map(({ category: c, depth }) => <option key={c.id} value={c.id}>{"　".repeat(depth) + c.name}</option>)}
          </select>
        </label>
        <label>
          区分
          <select value={form.kind} onChange={set("kind")}>
            {Object.entries(KIND_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        <label>対象学年<input type="number" min="1" max="9" value={form.target_year} onChange={set("target_year")} /></label>
        <label>開講学期<input list="terms" maxLength={20} value={form.term} onChange={set("term")} /></label>
        <datalist id="terms">{TERMS.map((t) => <option key={t} value={t} />)}</datalist>
      </div>
      {others.length > 0 && (
        <details>
          <summary>前提科目（任意）：{prerequisites.length}件</summary>
          <div className="checks">
            {others.map((c) => (
              <label key={c.id} className="check">
                <input type="checkbox" checked={prerequisites.includes(c.id)}
                  onChange={(e) => setPrerequisites(e.target.checked
                    ? [...prerequisites, c.id] : prerequisites.filter((id) => id !== c.id))} />
                {c.name}
              </label>
            ))}
          </div>
        </details>
      )}
      <label>備考<textarea rows={3} maxLength={2000} value={form.notes} onChange={set("notes")} /></label>
    </FormDialog>
  );
}
