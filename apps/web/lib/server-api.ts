import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

/** Sunucu tarafında, üyenin çereziyle API'den okur. */
export async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${apiUrl}/api/v1${path}`, {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (res.status === 404) notFound();
  if (res.status === 401) redirect("/giris");
  if (!res.ok) throw new Error(((await res.json()) as { error: { message: string } }).error.message);
  return (await res.json()) as T;
}

export type Params = Record<string, string | string[] | undefined>;

export function queryString(params: Params, override: Record<string, string> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...override })) {
    for (const x of [v].flat()) if (x) q.append(k, x);
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}
