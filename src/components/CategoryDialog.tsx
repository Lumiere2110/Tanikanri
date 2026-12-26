import { useState } from "react";
import type { PageProps } from "../App";
import type { Category } from "../types";
import { FormDialog, toNumber } from "./FormDialog";

export function CategoryDialog({ mutate, category, onClose }: PageProps & { category: Category | null; onClose: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [required, setRequired] = useState(String(category?.required_credits ?? 0));
  return (
    <FormDialog
      title={category ? "分類を編集" : "分類を追加"}
      onClose={onClose}
      onSave={() => mutate(category ? "PUT" : "POST", category ? `categories/${category.id}` : "categories",
        { name, required_credits: toNumber(required) })}
      onDelete={category ? () => mutate("DELETE", `categories/${category.id}`) : undefined}
      deleteMessage={`分類「${category?.name}」を削除しますか？`}
    >
      <label>分類名<input required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>
        必要単位数
        <input type="number" required min="0" max="999" step="0.5" value={required} onChange={(e) => setRequired(e.target.value)} />
      </label>
    </FormDialog>
  );
}
