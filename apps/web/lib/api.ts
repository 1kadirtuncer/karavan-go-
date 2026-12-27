import type { ApiError } from "@karavan/shared";

export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError["error"] };

export async function api<T = void>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Result<T>> {
  // Dosya yüklemelerinde tarayıcı başlığı kendisi yazar.
  const json = body !== undefined && !(body instanceof FormData);
  try {
    const res = await fetch(`/api/v1${path}`, {
      method,
      headers: json ? { "content-type": "application/json" } : undefined,
      body: json ? JSON.stringify(body) : (body as FormData | undefined),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : undefined;
    if (res.ok) return { ok: true, data: data as T };
    return { ok: false, error: (data as ApiError).error };
  } catch {
    return { ok: false, error: { code: "network", message: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip yeniden deneyin." } };
  }
}
