import { BOOKING_LABELS, type BookingSummary, formatDate, formatTL } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";

export const metadata: Metadata = { title: "Kiralamalar" };

function List({ title, items, empty }: { title: string; items: BookingSummary[]; empty: React.ReactNode }) {
  return (
    <section className="stack">
      <h2>{title}</h2>
      {!items.length && <p>{empty}</p>}
      <ul className="plain stack">
        {items.map((b) => (
          <li key={b.id}>
            <Link href={`/kiralamalarim/${b.id}`} className="card row-link conversation">
              {b.listing.coverUrl ? <img src={b.listing.coverUrl} alt="" /> : <div className="no-photo" />}
              <div>
                <strong>{b.listing.title}</strong>
                <p>
                  {formatDate(b.from)} – {formatDate(b.to)} · {formatTL(b.amount)}
                </p>
                <p className="meta">{b.otherName}</p>
                <span className="badge">{BOOKING_LABELS[b.status]}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function Page() {
  await requireMe("/kiralamalarim");
  const bookings = await get<BookingSummary[]>("/bookings");
  const received = bookings.filter((b) => b.role === "owner");
  return (
    <div className="narrow stack">
      <h1>Kiralamalar</h1>
      {received.length > 0 && <List title="Karavanlarıma gelenler" items={received} empty="" />}
      <List
        title="Kiraladıklarım"
        items={bookings.filter((b) => b.role === "renter")}
        empty={
          <>
            Henüz kiralamanız yok. <Link href="/ilanlar">İlanlara bakın</Link>.
          </>
        }
      />
    </div>
  );
}
