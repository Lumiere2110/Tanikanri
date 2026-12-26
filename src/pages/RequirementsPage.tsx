import { useMemo, useState } from "react";
import type { PageProps } from "../App";
import { CategoryDialog } from "../components/CategoryDialog";
import { RequirementTable } from "../components/RequirementTable";
import { computeStats } from "../lib/stats";
import type { Category } from "../types";

export function RequirementsPage(props: PageProps) {
  const stats = useMemo(() => computeStats(props.data), [props.data]);
  const [editing, setEditing] = useState<Category | null | undefined>();
  return (
    <>
      <div className="page-head">
        <h1>卒業要件</h1>
        <button className="primary" onClick={() => setEditing(null)}>分類を追加</button>
      </div>
      <section className="card">
        <p>合計 <b>{stats.required}</b> 単位が必要で、あと <b>{stats.remaining}</b> 単位です。</p>
        <p className="muted">必要単位数を超えて取った分は、ほかの分類の不足には数えません。</p>
        <RequirementTable rows={stats.categories} action={(c) => (
          <button onClick={() => setEditing(c)} aria-label={`${c.name}を編集`}>編集</button>
        )} />
      </section>
      {editing !== undefined && <CategoryDialog {...props} category={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
