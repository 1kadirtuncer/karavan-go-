import { formatPhone } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { requireMe } from "@/lib/session";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Hesabım" };

export default async function Page() {
  const me = await requireMe("/hesabim");
  return (
    <div className="narrow stack">
      <h1>
        Merhaba, {me.firstName}
      </h1>
      <section className="card">
        <dl>
          <dt>E-posta</dt>
          <dd>{me.email}</dd>
          <dt>Telefon</dt>
          <dd>
            {formatPhone(me.phone)}{" "}
            {me.phoneVerified ? <span className="badge ok">Doğrulandı</span> : <span className="badge">Doğrulanmadı</span>}
          </dd>
        </dl>
        {!me.phoneVerified && (
          <p>
            <Link href="/telefon-dogrula">Telefonunuzu doğrulayın</Link>
          </p>
        )}
      </section>
      <section className="card">
        <h2>Bilgilerim</h2>
        <ProfileForm me={me} />
      </section>
    </div>
  );
}
