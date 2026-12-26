import { useCallback, useEffect, useState } from "react";
import { api, ApiError, messageOf } from "./api";
import { CoursesPage } from "./pages/CoursesPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage, type Session } from "./pages/LoginPage";
import { RecordsPage } from "./pages/RecordsPage";
import { RequirementsPage } from "./pages/RequirementsPage";
import type { AppData } from "./types";

export interface PageProps {
  data: AppData;
  /** 保存してから最新の内容を読み直す */
  mutate: (method: string, path: string, body?: unknown) => Promise<void>;
}

const PAGES = [
  { path: "home", label: "ホーム", Page: HomePage },
  { path: "courses", label: "科目一覧", Page: CoursesPage },
  { path: "records", label: "単位登録", Page: RecordsPage },
  { path: "requirements", label: "卒業要件", Page: RequirementsPage },
];

const currentPath = () => location.hash.replace(/^#\/?/, "") || "home";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState("");
  const [path, setPath] = useState(currentPath);

  const load = useCallback(async () => {
    try {
      const next = await api<Session>("GET", "session");
      if (next.authenticated) setData(await api<AppData>("GET", "state"));
      else setData(null);
      setSession(next);
      setError("");
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const onHash = () => setPath(currentPath());
    // 別の端末で変更した内容を、画面に戻ったときに反映する
    const onVisible = () => document.visibilityState === "visible" && void load();
    addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      removeEventListener("hashchange", onHash);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const mutate = useCallback(async (method: string, target: string, body?: unknown) => {
    try {
      await api(method, target, body);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) void load();
      throw e;
    }
    await load();
  }, [load]);

  const errorBanner = error && (
    <p className="error" role="alert">
      {error} <button onClick={() => void load()}>再読み込み</button>
    </p>
  );
  if (!session) return <main className="center">{errorBanner || <p>読み込み中…</p>}</main>;
  if (!session.authenticated || !data) return <LoginPage session={session} onDone={load} />;

  const { Page } = PAGES.find((p) => p.path === path) ?? PAGES[0];
  return (
    <>
      <header>
        <strong className="brand">Tanikanri</strong>
        <nav aria-label="メイン">
          {PAGES.map((p) => (
            <a key={p.path} href={"#/" + p.path} aria-current={p.Page === Page ? "page" : undefined}>
              {p.label}
            </a>
          ))}
        </nav>
        <button
          className="quiet"
          onClick={() => mutate("POST", "logout", {}).catch((e) => setError(messageOf(e)))}
        >
          ログアウト
        </button>
      </header>
      <main>
        {errorBanner}
        <Page data={data} mutate={mutate} />
      </main>
    </>
  );
}
