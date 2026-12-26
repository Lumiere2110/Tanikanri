import { useEffect, useRef, useState, type ReactNode } from "react";
import { messageOf } from "../api";

interface Props {
  title: string;
  children: ReactNode;
  onSave: () => Promise<void>;
  onClose: () => void;
  onDelete?: () => Promise<void>;
  deleteMessage?: string;
}

/** 追加・編集に使う共通の入力画面。開くときに描画し、閉じるときに取り除く。 */
export function FormDialog({ title, children, onSave, onClose, onDelete, deleteMessage }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void run(onSave); }}>
        <h2>{title}</h2>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {onDelete && (
            <button type="button" className="danger" disabled={busy}
              onClick={() => confirm(deleteMessage ?? "削除しますか？") && void run(onDelete)}>
              削除
            </button>
          )}
          <span className="spacer" />
          <button type="button" disabled={busy} onClick={onClose}>キャンセル</button>
          <button className="primary" disabled={busy}>保存</button>
        </div>
      </form>
    </dialog>
  );
}

export const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));
