import { useState, type FormEvent } from "react";
import { api, messageOf } from "../api";

export interface Session {
  configured: boolean;
  authenticated: boolean;
  /** サーバーを動かしているPCから開いているか */
  local: boolean;
}

export function LoginPage({ session, onDone }: { session: Session; onDone: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const first = !session.configured;

  if (first && !session.local) {
    return (
      <main className="center">
        <h1>Tanikanri</h1>
        <p>最初のパスワードは、サーバーを動かしているPCで http://localhost を開いて設定してください。</p>
        <button onClick={() => void onDone()}>設定したので再読み込み</button>
      </main>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (first && password !== confirm) return setError("確認用のパスワードが一致しません");
    setBusy(true);
    try {
      await api("POST", first ? "setup" : "login", { password });
      await onDone();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <h1>Tanikanri</h1>
      <form className="card form" onSubmit={submit}>
        {first && <p>最初に、このアプリ専用のパスワードを決めてください（8文字以上）。</p>}
        <label>
          パスワード
          <input type="password" required minLength={first ? 8 : undefined} autoFocus
            autoComplete={first ? "new-password" : "current-password"}
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {first && (
          <label>
            パスワード（確認）
            <input type="password" required autoComplete="new-password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{first ? "設定して始める" : "ログイン"}</button>
      </form>
    </main>
  );
}
