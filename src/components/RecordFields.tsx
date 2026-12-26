import { STATUS_LABELS, TERMS, type AppData, type Course, type CourseRecord, type Status } from "../types";
import { toNumber } from "./FormDialog";

export interface RecordForm {
  status: Status;
  gradeId: string;
  year: string;
  term: string;
  earned: string;
}

export const toRecord = (form: RecordForm) => {
  const passed = form.status === "passed";
  return {
    status: form.status,
    grade_id: passed || form.status === "failed" ? toNumber(form.gradeId) : null,
    year: toNumber(form.year),
    term: form.term,
    earned_credits: passed ? toNumber(form.earned) : 0,
  };
};

export const fromRecord = (record: CourseRecord, course: Course): RecordForm => ({
  status: record.status,
  gradeId: String(record.grade_id ?? ""),
  year: String(record.year ?? ""),
  term: record.term,
  earned: String(record.status === "passed" ? record.earned_credits : course.credits),
});

/** 履修状況の入力欄。手入力フォームと編集画面で共用する。 */
export function RecordFields({ form, onChange, grades }: {
  form: RecordForm;
  onChange: (changes: Partial<RecordForm>) => void;
  grades: AppData["grades"];
}) {
  const passed = form.status === "passed";
  const graded = passed || form.status === "failed";
  return (
    <>
      <div className="row">
        <label>
          状態
          <select value={form.status} onChange={(e) => onChange({ status: e.target.value as Status, gradeId: "" })}>
            {Object.entries(STATUS_LABELS).filter(([k]) => k !== "untaken").map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        {graded && (
          <label>
            成績評価{!passed && "（任意）"}
            <select required={passed} value={form.gradeId} onChange={(e) => onChange({ gradeId: e.target.value })}>
              <option value="">選んでください</option>
              {grades.filter((g) => g.passing === passed).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {form.status === "failed" && <p className="muted">評価を選ぶと、その点数がGPAに含まれます。</p>}
      <div className="row">
        <label>
          {passed ? "取得年度" : "年度（任意）"}
          <input type="number" required={passed} min="1950" max="2200" value={form.year}
            onChange={(e) => onChange({ year: e.target.value })} />
        </label>
        <label>
          {passed ? "取得学期" : "学期（任意）"}
          <input list="record-terms" required={passed} maxLength={20} value={form.term}
            onChange={(e) => onChange({ term: e.target.value })} />
        </label>
      </div>
      <datalist id="record-terms">{TERMS.map((t) => <option key={t} value={t} />)}</datalist>
      {passed && (
        <label>
          取得単位数
          <input type="number" required min="0" max="99" step="0.5" value={form.earned}
            onChange={(e) => onChange({ earned: e.target.value })} />
        </label>
      )}
    </>
  );
}
