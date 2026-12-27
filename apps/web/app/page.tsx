import Link from "next/link";
import { getMe } from "@/lib/session";

export default async function Home() {
  const me = await getMe();
  return (
    <>
      <section className="hero">
        <h1>Karavanı doğrudan sahibinden kiralayın</h1>
        <p>
          Ödemeniz karavanı teslim alana kadar güvende bekler. Platform komisyonu yok: kira bedelinin tamamı karavan
          sahibine gider.
        </p>
        {!me && (
          <div className="actions">
            <Link href="/kayit" className="button">
              Üye ol
            </Link>
            <Link href="/giris" className="button secondary">
              Giriş yap
            </Link>
          </div>
        )}
      </section>
      <ul className="steps">
        <li className="card">
          <h2>Paran Güvende</h2>
          <p>Kira bedeli, teslim onaylanana kadar ödeme kuruluşunun korumalı hesabında tutulur.</p>
        </li>
        <li className="card">
          <h2>Numaralı karavanlar</h2>
          <p>Onaylanan her karavana KRV ile başlayan bir araç numarası verilir.</p>
        </li>
        <li className="card">
          <h2>İndirimli kamp</h2>
          <p>Kiralamanız süresince anlaşmalı kamp alanlarında indirimden yararlanırsınız.</p>
        </li>
      </ul>
      <p className="note">Uygulama yapım aşamasında: karavan ilanları ve kiralama henüz açılmadı.</p>
    </>
  );
}
