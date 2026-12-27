import type { CampCard } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { Cards } from "./cards";

export const metadata: Metadata = { title: "Kamp indirim kartı" };

export default async function Page() {
  await requireMe("/kamp-karti");
  const cards = await get<CampCard[]>("/me/camp-card");
  return (
    <div className="narrow stack">
      <h1>Kamp indirim kartı</h1>
      {cards.length ? (
        <p>İşletmeye bu ekranı gösterin. Karavandaki numara ekrandakiyle aynı olmalı. Kod kendiliğinden yenilenir.</p>
      ) : (
        <p>
          Kartınız, karavanı teslim aldığınızda açılır ve kiralama süresince geçerlidir.{" "}
          <Link href="/kiralamalarim">Kiralamalarım</Link>
        </p>
      )}
      <Cards initial={cards} />
    </div>
  );
}
