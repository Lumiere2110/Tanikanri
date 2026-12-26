import { useMemo } from "react";
import type { PageProps } from "../App";
import { CreditChart } from "../components/CreditChart";
import { RequirementTable } from "../components/RequirementTable";
import { computeStats, percent } from "../lib/stats";

export function HomePage({ data }: PageProps) {
  const stats = useMemo(() => computeStats(data), [data]);
  const unmet = stats.categories.filter((c) => c.remaining > 0);
  const rate = stats.rate === null ? null : percent(stats.rate);
  const tiles: [string, string | number, string][] = [
    ["卒業必要単位数", stats.required, "単位"],
    ["取得済み", stats.earned, "単位"],
    ["履修中", stats.enrolled, "単位"],
    ["未取得の必要単位", stats.remaining, "単位"],
    ["現在のGPA", stats.gpa === null ? "—" : stats.gpa.toFixed(2), ""],
    ["必修の未取得", stats.missingRequired.length, "科目"],
  ];

  return (
    <>
      <h1>ホーム</h1>
      <section className="card">
        <div className="progress-head">
          <h2>卒業要件の達成率</h2>
          <strong className="hero">{rate === null ? "—" : `${rate}%`}</strong>
        </div>
        {rate === null ? (
          <p>まだ必要単位数が設定されていません。<a href="#/requirements">卒業要件を設定する</a></p>
        ) : (
          <div className="bar" role="progressbar" aria-label="卒業要件の達成率" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rate}>
            <span style={{ width: `${rate}%` }} />
          </div>
        )}
      </section>

      <dl className="tiles">
        {tiles.map(([label, value, unit]) => (
          <div key={label} className="card">
            <dt>{label}</dt>
            <dd>{value}<small>{unit}</small></dd>
          </div>
        ))}
      </dl>

      {(unmet.length > 0 || stats.missingRequired.length > 0) && (
        <section className="card attention">
          <h2><span aria-hidden="true">！</span> 不足しているもの</h2>
          {unmet.length > 0 && (
            <ul>{unmet.map((c) => <li key={c.category.id}>{c.category.name}：あと <b>{c.remaining}</b> 単位</li>)}</ul>
          )}
          {stats.missingRequired.length > 0 && (
            <>
              <h3>未取得の必修科目</h3>
              <ul>{stats.missingRequired.map((c) => <li key={c.id}>{c.name}（{c.credits}単位）</li>)}</ul>
            </>
          )}
        </section>
      )}

      {stats.categories.length > 0 && (
        <section className="card">
          <h2>分類ごとの状況</h2>
          <CreditChart categories={stats.categories} />
          <RequirementTable rows={stats.categories} />
        </section>
      )}
    </>
  );
}
