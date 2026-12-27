import type { ListingCard as Card } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";

export const metadata: Metadata = { title: "Favorilerim" };

export default async function Page() {
  await requireMe("/favoriler");
  const { items } = await get<{ items: Card[] }>("/me/favorites");
  return (
    <>
      <h1>Favorilerim</h1>
      {items.length ? (
        <ul className="listings">
          {items.map((item) => (
            <ListingCard key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="note">
          Henüz favoriniz yok. <Link href="/ilanlar">İlanlara göz atın</Link>.
        </p>
      )}
    </>
  );
}
