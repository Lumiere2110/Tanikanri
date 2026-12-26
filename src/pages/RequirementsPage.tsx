import { useMemo, useState } from "react";
import type { PageProps } from "../App";
import { CategoryDialog } from "../components/CategoryDialog";
import { GoalCard } from "../components/GoalCard";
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
        <p className="muted">上位の分類は、下位の分類を含む小計です。必要数を超えた分は、別の分類の不足には数えません。</p>
        <RequirementTable rows={stats.categories} action={(c) => (
          <button onClick={() => setEditing(c)} aria-label={`${c.name}を編集`}>編集</button>
        )} />
      </section>
      {props.data.goals.map((g) => <GoalCard key={g.id} goal={g} data={props.data} stats={stats} />)}
      {editing !== undefined && <CategoryDialog {...props} category={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
