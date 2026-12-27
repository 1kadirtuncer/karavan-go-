import { formatPhone } from "@karavan/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/session";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Telefonunu doğrula" };

export default async function Page() {
  const me = await requireMe("/telefon-dogrula");
  if (me.phoneVerified) redirect("/hesabim");
  return (
    <div className="narrow">
      <h1>Telefonunuzu doğrulayın</h1>
      <p>{formatPhone(me.phone)} numarasına gönderilen 6 haneli kodu yazın. Numara yanlışsa hesabım sayfasından değiştirin.</p>
      <VerifyForm />
    </div>
  );
}
