import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safePath } from "@/lib/redirect";
import { getMe } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş yap" };

export default async function Page({ searchParams }: PageProps<"/giris">) {
  const next = safePath((await searchParams).devam);
  if (await getMe()) redirect(next);
  return (
    <div className="narrow">
      <h1>Giriş yap</h1>
      <p>
        Üye değil misiniz? <Link href="/kayit">Üye olun</Link>.
      </p>
      <LoginForm next={next} />
      <p>
        <Link href="/parolami-unuttum">Parolamı unuttum</Link>
      </p>
    </div>
  );
}
