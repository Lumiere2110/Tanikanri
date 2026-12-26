import { useState } from "react";
import type { PageProps } from "../App";
import { CourseDialog } from "../components/CourseDialog";
import { FormDialog, toNumber } from "../components/FormDialog";
import { STATUS_LABELS, TERMS, type Course, type Grade, type Status } from "../types";

export function RecordsPage(props: PageProps) {
  const { data } = props;
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const [recording, setRecording] = useState<Course>();
  const [course, setCourse] = useState<Course | null | undefined>();
  const [grade, setGrade] = useState<Grade | null | undefined>();
  const records = new Map(data.records.map((r) => [r.course_id, r]));
  const grades = new Map(data.grades.map((g) => [g.id, g]));
  const statusOf = (c: Course): Status => records.get(c.id)?.status ?? "untaken";
  const word = query.trim().normalize("NFKC").toLowerCase();
  const years = [...new Set(data.courses.flatMap((c) => c.target_year ?? []))].sort();
  const courses = data.courses.filter((c) =>
    (!year || c.target_year === Number(year)) && (!filter || statusOf(c) === filter) && c.name.normalize("NFKC").toLowerCase().includes(word))
    .sort((a, b) => (a.target_year ?? 99) - (b.target_year ?? 99) || a.id - b.id);

  return (
    <>
      <div className="page-head">
        <h1>単位登録</h1>
        <button className="primary" disabled={!data.categories.length} onClick={() => setCourse(null)}>科目を追加</button>
      </div>
      <div className="filters">
        <input type="search" placeholder="科目名で検索" aria-label="検索" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="学年で絞り込み" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">すべての学年</option>
          {years.map((y) => <option key={y} value={y}>{y}年</option>)}
        </select>
        <select aria-label="状態で絞り込み" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">すべての状態</option>
          {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      <p className="muted" aria-live="polite">{courses.length}件</p>
      <ul className="list">
        {courses.map((c) => {
          const r = records.get(c.id);
          return (
            <li key={c.id} className="card item">
              <div>
                <strong>{c.name}</strong> <span className={`badge ${statusOf(c)}`}>{STATUS_LABELS[statusOf(c)]}</span>
                <p className="muted">
                  {[r?.status === "passed" ? `${r.earned_credits}単位取得` : `${c.credits}単位`,
                    r?.grade_id != null && `評価：${grades.get(r.grade_id)?.name}`, r?.year && `${r.year}年度`, r?.term]
                    .filter(Boolean).join(" ・ ")}
                </p>
              </div>
              <div className="buttons">
                <button onClick={() => setRecording(c)} aria-label={`${c.name}の履修状況を登録`}>履修状況</button>
                <button onClick={() => setCourse(c)} aria-label={`${c.name}を編集`}>科目を編集</button>
              </div>
            </li>
          );
        })}
      </ul>

      <section className="card">
        <div className="page-head">
          <h2>成績評価の設定</h2>
          <button onClick={() => setGrade(null)}>評価を追加</button>
        </div>
        <p className="muted">大学の制度に合わせて変更してください。点数が空の評価はGPAに含めません。</p>
        <ul className="grades">
          {data.grades.map((g) => (
            <li key={g.id}>
              <button onClick={() => setGrade(g)} aria-label={`評価「${g.name}」を編集`}>
                <b>{g.name}</b> {g.point ?? "対象外"}（{g.passing ? "合格" : "不合格"}）
              </button>
            </li>
          ))}
        </ul>
      </section>

      {recording && <RecordDialog {...props} course={recording} onClose={() => setRecording(undefined)} />}
      {course !== undefined && <CourseDialog {...props} course={course} onClose={() => setCourse(undefined)} />}
      {grade !== undefined && <GradeDialog {...props} grade={grade} onClose={() => setGrade(undefined)} />}
    </>
  );
}

function RecordDialog({ data, mutate, course, onClose }: PageProps & { course: Course; onClose: () => void }) {
  const record = data.records.find((r) => r.course_id === course.id);
  const [status, setStatus] = useState<Status>(record?.status ?? "untaken");
  const [gradeId, setGradeId] = useState(String(record?.grade_id ?? ""));
  const [year, setYear] = useState(String(record?.year ?? ""));
  const [term, setTerm] = useState(record?.term ?? (course.term.includes("・") ? "" : course.term));
  const [earned, setEarned] = useState(String(record?.status === "passed" ? record.earned_credits : course.credits));
  const passed = status === "passed";
  const graded = passed || status === "failed";

  return (
    <FormDialog
      title={`${course.name}の履修状況`}
      onClose={onClose}
      onSave={() => mutate("PUT", `records/${course.id}`, {
        status,
        grade_id: graded ? toNumber(gradeId) : null,
        year: toNumber(year),
        term,
        earned_credits: passed ? toNumber(earned) : 0,
      })}
    >
      <label>
        状態
        <select value={status} onChange={(e) => { setStatus(e.target.value as Status); setGradeId(""); }}>
          {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </label>
      {graded && (
        <label>
          成績評価{!passed && "（任意）"}
          <select required={passed} value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
            <option value="">選んでください</option>
            {data.grades.filter((g) => g.passing === passed).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      )}
      {status === "failed" && <p className="muted">評価を選ぶと、その点数がGPAに含まれます。</p>}
      {status !== "untaken" && (
        <div className="row">
          <label>
            {passed ? "取得年度" : "年度（任意）"}
            <input type="number" required={passed} min="1950" max="2200" value={year} onChange={(e) => setYear(e.target.value)} />
          </label>
          <label>
            {passed ? "取得学期" : "学期（任意）"}
            <input list="record-terms" required={passed} maxLength={20} value={term} onChange={(e) => setTerm(e.target.value)} />
          </label>
          <datalist id="record-terms">{TERMS.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
      )}
      {passed && (
        <label>
          取得単位数
          <input type="number" required min="0" max="99" step="0.5" value={earned} onChange={(e) => setEarned(e.target.value)} />
        </label>
      )}
    </FormDialog>
  );
}

function GradeDialog({ mutate, grade, onClose }: PageProps & { grade: Grade | null; onClose: () => void }) {
  const [name, setName] = useState(grade?.name ?? "");
  const [point, setPoint] = useState(String(grade?.point ?? ""));
  const [passing, setPassing] = useState(grade?.passing ?? true);
  return (
    <FormDialog
      title={grade ? "評価を編集" : "評価を追加"}
      onClose={onClose}
      onSave={() => mutate(grade ? "PUT" : "POST", grade ? `grades/${grade.id}` : "grades",
        { name, point: toNumber(point), passing })}
      onDelete={grade ? () => mutate("DELETE", `grades/${grade.id}`) : undefined}
      deleteMessage={`評価「${grade?.name}」を削除しますか？`}
    >
      <label>評価名<input required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></label>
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
