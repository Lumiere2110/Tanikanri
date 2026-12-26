import { BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, Tooltip } from "chart.js";
import { useEffect, useRef, useState } from "react";
import type { CategoryStats } from "../lib/stats";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Legend, Tooltip);

export function CreditChart({ categories }: { categories: CategoryStats[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => style.getPropertyValue(name).trim();
    const series = (label: string, data: number[], fill: string) => ({
      label, data, backgroundColor: color(fill), borderColor: color("--surface"),
      borderWidth: { right: 2 }, borderSkipped: false as const, maxBarThickness: 22,
    });
    const chart = new Chart(canvas.current!, {
      type: "bar",
      data: {
        // 長い分類名は折り返す
        labels: categories.map((c) => c.category.name.match(/.{1,8}/gu) ?? ""),
        datasets: [
          series("取得済み", categories.map((c) => c.earned), "--series-1"),
          series("履修中", categories.map((c) => c.enrolled), "--series-2"),
          series("履修中を含めても不足", categories.map((c) => Math.max(0, c.required - c.earned - c.enrolled)), "--track"),
        ],
      },
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", axis: "y", intersect: false },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: color("--line") }, ticks: { color: color("--muted") },
            title: { display: true, text: "単位", color: color("--muted") } },
          y: { stacked: true, grid: { display: false }, ticks: { color: color("--text") } },
        },
        plugins: {
          legend: { position: "bottom", labels: { color: color("--text"), boxWidth: 12, boxHeight: 12 } },
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}：${item.formattedValue}単位` } },
        },
      },
    });
    return () => chart.destroy();
  }, [categories, dark]);

  return (
    <div className="chart" style={{ height: 100 + categories.length * 44 }}>
      <canvas ref={canvas} role="img" aria-label="分類ごとの取得済み・履修中・残りの単位数。数値は下の表にあります。" />
    </div>
  );
}
