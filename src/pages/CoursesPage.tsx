import { useState } from "react";
import type { PageProps } from "../App";
import { CourseDialog } from "../components/CourseDialog";
import { flattenCategories } from "../lib/stats";
import { KIND_LABELS, type Course } from "../types";

type Sort = "name" | "code" | "credits" | "target_year" | "category";

export function CoursesPage(props: PageProps) {
  const { data } = props;
  const [editing, setEditing] = useState<Course | null | undefined>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [descending, setDescending] = useState(false);

  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const courseNames = new Map(data.courses.map((c) => [c.id, c.name]));
  const terms = [...new Set(data.courses.flatMap((c) => c.term.split("・")).filter(Boolean))].sort();
  const years = [...new Set(data.courses.flatMap((c) => c.target_year ?? []))].sort();
  const words = query.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
  // 上位の分類で絞り込んだときは、下位の分類も含める
  const inCategory = new Set([Number(category), ...flattenCategories(data.categories, Number(category)).map((c) => c.category.id)]);
  const key = (c: Course) => (sort === "category" ? names.get(c.category_id) ?? "" : c[sort] ?? Infinity);

  const courses = data.courses
    .filter((c) => {
      const target = `${c.name} ${c.code} ${c.notes}`.normalize("NFKC").toLowerCase();
      return words.every((w) => target.includes(w))
        && (!category || inCategory.has(c.category_id))
        && (!kind || c.kind === kind)
        && (!year || c.target_year === Number(year))
        && (!term || c.term.split("・").includes(term));
    })
    .sort((a, b) => {
      const [x, y] = [key(a), key(b)];
      const order = typeof x === "string" ? x.localeCompare(String(y), "ja", { numeric: true })
        : x === y ? 0 : x < Number(y) ? -1 : 1;
      return (descending ? -order : order) || a.id - b.id;
    });

  return (
    <>
      <div className="page-head">
        <h1>科目一覧</h1>
        <button className="primary" disabled={!data.categories.length} onClick={() => setEditing(null)}>科目を追加</button>
      </div>
      {!data.categories.length && <p>先に<a href="#/requirements">分類を追加</a>してください。</p>}
      <div className="filters">
        <input type="search" placeholder="科目名・コード・備考で検索" aria-label="検索" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="分類で絞り込み" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">すべての分類</option>
          {flattenCategories(data.categories).map(({ category: c, depth }) => <option key={c.id} value={c.id}>{"　".repeat(depth) + c.name}</option>)}
        </select>
        <select aria-label="区分で絞り込み" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">すべての区分</option>
          {Object.entries(KIND_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select aria-label="学年で絞り込み" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">すべての学年</option>
          {years.map((y) => <option key={y} value={y}>{y}年</option>)}
        </select>
        <select aria-label="学期で絞り込み" value={term} onChange={(e) => setTerm(e.target.value)}>
          <option value="">すべての学期</option>
          {terms.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="並び替え" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="name">科目名順</option>
          <option value="code">コード順</option>
          <option value="category">分類順</option>
          <option value="target_year">学年順</option>
          <option value="credits">単位数順</option>
        </select>
        <button onClick={() => setDescending(!descending)}>{descending ? "↓ 降順" : "↑ 昇順"}</button>
      </div>
      <p className="muted" aria-live="polite">{courses.length}件</p>
      <ul className="list">
        {courses.map((c) => (
          <li key={c.id} className="card item">
            <div>
              <strong>{c.name}</strong> {c.code && <span className="muted">{c.code}</span>}
              <p className="muted">
                {[`${c.credits}単位`, names.get(c.category_id), KIND_LABELS[c.kind], c.target_year && `${c.target_year}年`, c.term]
                  .filter(Boolean).join(" ・ ")}
              </p>
              {c.prerequisite_ids.length > 0 && (
                <p className="muted">前提：{c.prerequisite_ids.map((id) => courseNames.get(id)).join("、")}</p>
              )}
              {c.notes && <p className="notes">{c.notes}</p>}
            </div>
            <button onClick={() => setEditing(c)} aria-label={`${c.name}を編集`}>編集</button>
          </li>
        ))}
      </ul>
      {editing !== undefined && <CourseDialog {...props} course={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
