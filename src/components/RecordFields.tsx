import { STATUS_LABELS, TERMS, type AppData, type Course, type CourseRecord, type Status } from "../types";
import { gradeForScore, scoreRange } from "../lib/entry";
import { toNumber } from "./FormDialog";

export interface RecordForm {
  status: Status;
  gradeId: string;
  score: string;
  year: string;
  term: string;
  earned: string;
}

export const toRecord = (form: RecordForm) => {
  const passed = form.status === "passed";
  const graded = passed || form.status === "failed";
  return {
    status: form.status,
    grade_id: graded ? toNumber(form.gradeId) : null,
    score: graded ? toNumber(form.score) : null,
    year: toNumber(form.year),
    term: form.term,
    earned_credits: passed ? toNumber(form.earned) : 0,
  };
};

export const fromRecord = (record: CourseRecord, course: Course): RecordForm => ({
  status: record.status,
  gradeId: String(record.grade_id ?? ""),
  score: String(record.score ?? ""),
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

  // 評価が決まれば、合否（取得済み・不合格）も決まる
  const withGrade = (id: string): Partial<RecordForm> => {
    const grade = grades.find((g) => String(g.id) === id);
    return grade ? { gradeId: id, status: grade.passing ? "passed" : "failed" } : { gradeId: id };
  };
  const changeScore = (score: string) => {
    const grade = gradeForScore(grades, toNumber(score));
    onChange({ score, ...(grade ? withGrade(String(grade.id)) : {}) });
  };
  const changeGrade = (id: string) => {
    // 点数と合わない評価を選んだときは、点数を消す
    const matches = String(gradeForScore(grades, toNumber(form.score))?.id) === id;
    onChange({ ...withGrade(id), ...(matches ? {} : { score: "" }) });
  };

  return (
    <>
      <div className="row">
        <label>
          状態
          <select value={form.status} onChange={(e) => onChange({ status: e.target.value as Status, gradeId: "", score: "" })}>
            {Object.entries(STATUS_LABELS).filter(([k]) => k !== "untaken").map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        {graded && (
          <label>
            点数（任意）
            <input type="number" min="0" max="100" step="1" placeholder="入力すると評価が決まります" value={form.score}
              onChange={(e) => changeScore(e.target.value)} />
          </label>
        )}
      </div>
      {graded && (
        <label>
          成績評価{!passed && "（任意）"}
          <select required={passed} value={form.gradeId} onChange={(e) => changeGrade(e.target.value)}>
            <option value="">選んでください</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {[g.name, scoreRange(grades, g), !g.passing && "不合格"].filter(Boolean).join("・")}
              </option>
            ))}
          </select>
        </label>
      )}
      {form.status === "failed" && <p className="muted">不合格のため、単位は加算されません。評価を選ぶと、その点数がGPAに含まれます。</p>}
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
