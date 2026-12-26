import { evaluateGoal, type Stats } from "../lib/stats";
import type { AppData, Goal } from "../types";

export function GoalCard({ goal, data, stats }: { goal: Goal; data: AppData; stats: Stats }) {
  const { met, rules } = evaluateGoal(goal, data, stats);
  return (
    <section className="card">
      <div className="page-head">
        <h2>{goal.name}</h2>
        {met ? <span className="badge good">✓ 達成</span> : <span className="badge warn">！ 未達成</span>}
      </div>
      {goal.note && <p className="muted">{goal.note}</p>}
      <ul className="rules">
        {rules.map(({ rule, met: ok, earned, missing }) => (
          <li key={rule.id}>
            <span aria-label={ok ? "達成" : "未達成"}>{ok ? "✓" : "・"}</span> {rule.label}：
            {rule.min_credits === null
              ? <b>{rule.course_ids.length - missing.length} / {rule.course_ids.length} 科目</b>
              : <b>{earned} / {rule.min_credits} 単位</b>}
            {missing.length > 0 && (
              <details>
                <summary>未取得の科目</summary>
                <p className="muted">{missing.map((c) => c.name).join("、")}</p>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
