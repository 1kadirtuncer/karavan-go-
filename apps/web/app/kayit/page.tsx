import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/session";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Üye ol" };

export default async function Page() {
  if (await getMe()) redirect("/hesabim");
  return (
    <div className="narrow">
      <h1>Üye ol</h1>
      <p>
        Tek üyelikle hem karavan kiralar hem kiraya verirsiniz. Üye misiniz? <Link href="/giris">Giriş yapın</Link>.
      </p>
      <RegisterForm />
    </div>
  );
}
