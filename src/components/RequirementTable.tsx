import type { ReactNode } from "react";
import type { CategoryStats } from "../lib/stats";
import type { Category } from "../types";

export function RequirementTable({ rows, action }: { rows: CategoryStats[]; action?: (c: Category) => ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>分類</th><th className="num">必要</th><th className="num">取得</th>
            <th className="num">履修中</th><th className="num">不足</th><th className="wide">状況</th>
            {action && <th><span className="sr-only">操作</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.category.id}>
              <td style={{ paddingLeft: `calc(0.3rem + ${r.depth} * var(--indent))` }} className={r.depth ? undefined : "root"}>
                {r.category.name}
                {r.category.max_credits !== null && <span className="muted">（{r.category.max_credits}単位まで算入）</span>}
              </td>
              <td className="num">{r.required || "—"}</td>
              <td className="num">{r.earned}</td>
              <td className="num">{r.enrolled}</td>
              <td className="num">{r.remaining}</td>
              <td className="wide">
                {r.required === 0 && r.remaining === 0 ? <span className="muted">—</span>
                  : r.remaining === 0 ? <span className="badge good">✓ 達成</span>
                    : <span className="badge warn">！ 未達成</span>}
              </td>
              {action && <td className="num">{action(r.category)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
