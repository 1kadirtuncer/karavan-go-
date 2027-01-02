import type { Metadata } from "next";
import Link from "next/link";
import { OWNER_STEPS, Steps } from "@/components/steps";
import { getMe } from "@/lib/session";
import { Calculator } from "./calculator";

export const metadata: Metadata = { title: "Karavanını kiraya ver" };

export default async function Page() {
  const me = await getMe();
  const start = (
    <Link href={me ? "/karavanlarim/yeni" : "/kayit"} className="button">
      Ücretsiz ilan ver
    </Link>
  );
  return (
    <>
      <div className="intro">
        <div>
          <h1>Karavanın boş durmasın, kazansın</h1>
          <p>
            İlan vermek ücretsiz ve platform komisyonu yok: kira bedelinin tamamı senin. Takvim, fiyat ve kurallar sende.
          </p>
          {start}
        </div>
        <Calculator />
      </div>
      <section className="section">
        <h2 className="section-title">Üç adımda kiraya ver</h2>
        <Steps items={OWNER_STEPS} />
      </section>
      <p className="actions section">{start}</p>
    </>
  );
}
