import { useState } from "react";
import type { PageProps } from "../App";
import { EntryForm } from "../components/EntryForm";
import { FormDialog, toNumber } from "../components/FormDialog";
import { fromRecord, RecordFields, toRecord, type RecordForm } from "../components/RecordFields";
import { normalizeName, scoreRange } from "../lib/entry";
import { STATUS_LABELS, type Course, type Grade } from "../types";

export function RecordsPage(props: PageProps) {
  const { data } = props;
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState("");
  const [recording, setRecording] = useState<Course>();
  const [grade, setGrade] = useState<Grade | null | undefined>();
  const records = new Map(data.records.map((r) => [r.course_id, r]));
  const grades = new Map(data.grades.map((g) => [g.id, g]));
  const whenOf = (r: { year: number | null; term: string }) => [r.year && `${r.year}年度`, r.term].filter(Boolean).join(" ");
  const periods = [...new Set(data.records.map(whenOf).filter(Boolean))].sort().reverse();
  const word = normalizeName(query);
  const rows = data.courses.flatMap((course) => {
    const record = records.get(course.id);
    return record && (!when || whenOf(record) === when) && (!filter || record.status === filter)
      && normalizeName(course.name).includes(word) ? [{ course, record }] : [];
  });

  return (
    <>
      <h1>単位登録</h1>
      <EntryForm {...props} />
      <h2>登録した科目</h2>
      <div className="filters">
        <input type="search" placeholder="科目名で検索" aria-label="検索" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="時期で絞り込み" value={when} onChange={(e) => setWhen(e.target.value)}>
          <option value="">すべての時期</option>
          {periods.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select aria-label="状態で絞り込み" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">すべての状態</option>
          {Object.entries(STATUS_LABELS).filter(([k]) => k !== "untaken").map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      <p className="muted" aria-live="polite">{rows.length}件</p>
      <ul className="list">
        {rows.map(({ course: c, record: r }) => (
          <li key={c.id} className="card item">
            <div>
              <strong>{c.name}</strong> <span className={`badge ${r.status}`}>{STATUS_LABELS[r.status]}</span>
              <p className="muted">
                {[r.status === "passed" ? `${r.earned_credits}単位取得` : `${c.credits}単位`,
                  r.grade_id != null && `評価：${grades.get(r.grade_id)?.name}${r.score === null ? "" : `（${r.score}点）`}`, whenOf(r)]
                  .filter(Boolean).join(" ・ ")}
              </p>
            </div>
            <button onClick={() => setRecording(c)} aria-label={`${c.name}の履修状況を編集`}>編集</button>
          </li>
        ))}
      </ul>

      <section className="card">
        <div className="page-head">
          <h2>成績評価の設定</h2>
          <button onClick={() => setGrade(null)}>評価を追加</button>
        </div>
        <p className="muted">大学の制度に合わせて変更してください。GPAの値が空の評価はGPAに含めません。</p>
        <ul className="grades">
          {data.grades.map((g) => (
            <li key={g.id}>
              <button onClick={() => setGrade(g)} aria-label={`評価「${g.name}」を編集`}>
                <b>{g.name}</b> {[scoreRange(data.grades, g), g.passing ? "合格" : "不合格", `GPA ${g.point ?? "対象外"}`].filter(Boolean).join("・")}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {recording && <RecordDialog {...props} course={recording} onClose={() => setRecording(undefined)} />}
      {grade !== undefined && <GradeDialog {...props} grade={grade} onClose={() => setGrade(undefined)} />}
    </>
  );
}

function RecordDialog({ data, mutate, course, onClose }: PageProps & { course: Course; onClose: () => void }) {
  const record = data.records.find((r) => r.course_id === course.id);
  const [form, setForm] = useState<RecordForm>(() => record ? fromRecord(record, course)
    : { status: "enrolled", gradeId: "", score: "", year: "", term: "", earned: String(course.credits) });

  return (
    <FormDialog
      title={`${course.name}の履修状況`}
      onClose={onClose}
      onSave={() => mutate("PUT", `records/${course.id}`, toRecord(form))}
      onDelete={() => mutate("PUT", `records/${course.id}`, { status: "untaken" })}
      deleteMessage={`「${course.name}」の履修状況と成績を取り消して、未履修に戻しますか？ 科目は科目一覧に残ります。`}
    >
      <RecordFields form={form} grades={data.grades} onChange={(changes) => setForm((f) => ({ ...f, ...changes }))} />
    </FormDialog>
  );
}

function GradeDialog({ mutate, grade, onClose }: PageProps & { grade: Grade | null; onClose: () => void }) {
  const [name, setName] = useState(grade?.name ?? "");
  const [point, setPoint] = useState(String(grade?.point ?? ""));
  const [minScore, setMinScore] = useState(String(grade?.min_score ?? ""));
  const [passing, setPassing] = useState(grade?.passing ?? true);
  return (
    <FormDialog
      title={grade ? "評価を編集" : "評価を追加"}
      onClose={onClose}
      onSave={() => mutate(grade ? "PUT" : "POST", grade ? `grades/${grade.id}` : "grades",
        { name, point: toNumber(point), passing, min_score: toNumber(minScore) })}
      onDelete={grade ? () => mutate("DELETE", `grades/${grade.id}`) : undefined}
      deleteMessage={`評価「${grade?.name}」を削除しますか？`}
    >
      <label>評価名<input required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>
        何点以上でこの評価になるか（任意）
        <input type="number" min="0" max="100" step="1" value={minScore} onChange={(e) => setMinScore(e.target.value)} />
      </label>
      <label>
        GPAの点数（空ならGPA対象外）
        <input type="number" min="0" max="100" step="any" value={point} onChange={(e) => setPoint(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={passing} onChange={(e) => setPassing(e.target.checked)} />
        合格（単位を取得できる）
      </label>
    </FormDialog>
  );
}
