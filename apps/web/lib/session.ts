import type { Me } from "@karavan/shared";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

/** Sunucu tarafında oturumdaki üyeyi okur; giriş yoksa null. */
export const getMe = cache(async (): Promise<Me | null> => {
  const cookie = (await cookies()).toString();
  if (!cookie.includes("karavan_oturum=")) return null;
  try {
    const res = await fetch(`${apiUrl}/api/v1/me`, { headers: { cookie }, cache: "no-store" });
    return res.ok ? ((await res.json()) as Me) : null;
  } catch {
    return null;
  }
});

export async function requireMe(path: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/giris?devam=${encodeURIComponent(path)}`);
  return me;
}
