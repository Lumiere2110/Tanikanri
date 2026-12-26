export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = unknown>(method: string, path: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: data === undefined ? undefined : { "Content-Type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new ApiError(0, "サーバーに接続できません。PCでサーバーが動いているか確認してください。");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, result.error ?? "エラーが起きました");
  return result as T;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "エラーが起きました");
