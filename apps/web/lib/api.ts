import type { ApiError } from "@karavan/shared";

export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError["error"] };

export async function api<T = void>(method: "POST" | "PATCH", path: string, body?: unknown): Promise<Result<T>> {
  try {
    const res = await fetch(`/api/v1${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : undefined;
    if (res.ok) return { ok: true, data: data as T };
    return { ok: false, error: (data as ApiError).error };
  } catch {
    return { ok: false, error: { code: "network", message: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip yeniden deneyin." } };
  }
}
