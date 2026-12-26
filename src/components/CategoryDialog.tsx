import { useState } from "react";
import type { PageProps } from "../App";
import { flattenCategories } from "../lib/stats";
import type { Category } from "../types";
import { FormDialog, toNumber } from "./FormDialog";

export function CategoryDialog({ data, mutate, category, onClose }: PageProps & { category: Category | null; onClose: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [required, setRequired] = useState(String(category?.required_credits ?? 0));
  const [parent, setParent] = useState(String(category?.parent_id ?? ""));
  const [limit, setLimit] = useState(String(category?.max_credits ?? ""));
  const below = new Set(category ? [category.id, ...flattenCategories(data.categories, category.id).map((c) => c.category.id)] : []);
  return (
    <FormDialog
      title={category ? "分類を編集" : "分類を追加"}
      onClose={onClose}
      onSave={() => mutate(category ? "PUT" : "POST", category ? `categories/${category.id}` : "categories",
        { name, required_credits: toNumber(required), parent_id: toNumber(parent), max_credits: toNumber(limit) })}
      onDelete={category ? () => mutate("DELETE", `categories/${category.id}`) : undefined}
      deleteMessage={`分類「${category?.name}」を削除しますか？`}
    >
      <label>分類名<input required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>
        必要単位数
        <input type="number" required min="0" max="999" step="0.5" value={required} onChange={(e) => setRequired(e.target.value)} />
      </label>
      <label>
        上位の分類（任意）
        <select value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">なし</option>
          {flattenCategories(data.categories).filter((c) => !below.has(c.category.id)).map((c) => (
            <option key={c.category.id} value={c.category.id}>{"　".repeat(c.depth) + c.category.name}</option>
          ))}
        </select>
      </label>
      <label>
        算入する上限（任意）
        <input type="number" min="0" max="999" step="0.5" value={limit} onChange={(e) => setLimit(e.target.value)} />
      </label>
    </FormDialog>
  );
}
