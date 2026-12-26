import { useRef, useState, type FormEvent } from "react";
import type { PageProps } from "../App";
import { messageOf } from "../api";
import { findCourse } from "../lib/entry";
import { flattenCategories } from "../lib/stats";
import { KIND_LABELS, STATUS_LABELS, type Kind } from "../types";
import { toNumber } from "./FormDialog";
import { fromRecord, RecordFields, toRecord, type RecordForm } from "./RecordFields";

/** 今の年度と学期（4〜9月を前期とする） */
function currentTerm(): Pick<RecordForm, "year" | "term"> {
  const now = new Date();
  const month = now.getMonth() + 1;
  return { year: String(now.getFullYear() - (month < 4 ? 1 : 0)), term: month >= 4 && month < 10 ? "前期" : "後期" };
}

/** 科目名を打ち込んで登録するフォーム。一覧にない科目は、その場で追加する。 */
export function EntryForm({ data, mutate }: PageProps) {
  const [name, setName] = useState("");
  const [form, setForm] = useState<RecordForm>({ status: "passed", gradeId: "", score: "", earned: "", ...currentTerm() });
  const [added, setAdded] = useState({ category: "", kind: "elective" as Kind, credits: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const course = findCourse(data.courses, name);
  const record = course && data.records.find((r) => r.course_id === course.id);
  const isNew = name.trim() !== "" && !course;
  const passed = form.status === "passed";

  function changeName(value: string) {
    setName(value);
    setDone("");
    setError("");
    const next = findCourse(data.courses, value);
    if (!next || next === course) return;
    const old = data.records.find((r) => r.course_id === next.id);
    // 入力中の状態は変えず、登録済みの年度・学期と科目の単位数だけを入れる
    setForm((f) => ({
      ...f,
      earned: String(next.credits),
      ...(old ? { year: String(old.year ?? f.year), term: old.term || f.term }
        : next.term && !next.term.includes("・") ? { term: next.term } : {}),
      ...(old && old.status === f.status ? fromRecord(old, next) : {}),
    }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    // 履修中から取得済みへの変更は普段の操作なので、成績が消えるときだけ確認する
    const graded = record?.status === "passed" || record?.status === "failed";
    if (graded && !confirm(`「${course?.name}」は「${STATUS_LABELS[record.status]}」で登録済みです。上書きしますか？`)) return;
    setBusy(true);
    setError("");
    try {
      if (course) {
        await mutate("PUT", `records/${course.id}`, toRecord(form));
      } else {
        const credits = toNumber(passed ? form.earned : added.credits);
        await mutate("POST", "records", {
          course: { name, credits, category_id: toNumber(added.category), kind: added.kind, term: form.term },
          record: toRecord(form),
        });
      }
      setDone(`「${course?.name ?? name.trim()}」を${STATUS_LABELS[form.status]}で登録しました`);
      setName("");
      // 不合格の次も、取得済みの入力から始める
      setForm({ ...form, status: form.status === "failed" ? "passed" : form.status, gradeId: "", score: "", earned: "" });
      setAdded({ ...added, credits: "" });
      nameInput.current?.focus();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" aria-label="履修した科目の入力" onSubmit={submit}>
      <h2>履修した科目を入力</h2>
      <label>
        科目名
        <input ref={nameInput} required maxLength={100} list="course-names" autoComplete="off"
          placeholder="科目名を入力" value={name} onChange={(e) => changeName(e.target.value)} />
      </label>
      <datalist id="course-names">{data.courses.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      {course && (
        <p className="muted">
          {course.name}・{course.credits}単位・{data.categories.find((c) => c.id === course.category_id)?.name}
          {record && `（${STATUS_LABELS[record.status]}で登録済み）`}
        </p>
      )}
      {isNew && (
        <>
          <p className="muted">科目一覧にない名前です。新しい科目として追加するときは、分類も選んでください。</p>
          <div className="row">
            <label>
              科目分類
              <select required value={added.category} onChange={(e) => setAdded({ ...added, category: e.target.value })}>
                <option value="">選んでください</option>
                {flattenCategories(data.categories).map(({ category: c, depth }) => (
                  <option key={c.id} value={c.id}>{"　".repeat(depth) + c.name}</option>
                ))}
              </select>
            </label>
            <label>
              区分
              <select value={added.kind} onChange={(e) => setAdded({ ...added, kind: e.target.value as Kind })}>
                {Object.entries(KIND_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
          </div>
          {!passed && (
            <label>
              単位数
              <input type="number" required min="0" max="99" step="0.5" value={added.credits}
                onChange={(e) => setAdded({ ...added, credits: e.target.value })} />
            </label>
          )}
        </>
      )}
      <RecordFields form={form} grades={data.grades} onChange={(changes) => setForm((f) => ({ ...f, ...changes }))} />
      {error && <p className="error" role="alert">{error}</p>}
      <p className="muted" role="status">{done}</p>
      <button className="primary" disabled={busy}>登録</button>
    </form>
  );
}
