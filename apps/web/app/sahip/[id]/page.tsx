import { formatResponseTime, type OwnerProfile } from "@karavan/shared";
import type { Metadata } from "next";
import { ListingCard } from "@/components/listing-card";
import { get } from "@/lib/server-api";

export const metadata: Metadata = { title: "Karavan sahibi" };

export default async function Page({ params }: PageProps<"/sahip/[id]">) {
  const { id } = await params;
  const owner = await get<OwnerProfile>(`/owners/${encodeURIComponent(id)}`);
  return (
    <div className="stack">
      <h1>
        {owner.name} {owner.verified && <span className="badge ok">Kimliği doğrulandı</span>}
      </h1>
      <p className="meta">
        {new Date(owner.memberSince).toLocaleDateString("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" })}{" "}
        tarihinden beri üye
      </p>
      <section className="card">
        <dl>
          <dt>Puan</dt>
          <dd>
            {owner.ratingCount ? `★ ${owner.ratingAverage?.toLocaleString("tr-TR")} (${owner.ratingCount} yorum)` : "Henüz yorum yok"}
          </dd>
          <dt>Yanıt süresi</dt>
          <dd>{formatResponseTime(owner.responseMinutes)}</dd>
          <dt>Tamamlanan kiralama</dt>
          <dd>{owner.completedRentals}</dd>
          <dt>Yayındaki ilan</dt>
          <dd>{owner.listings.length}</dd>
        </dl>
      </section>
      {owner.bio && (
        <section>
          <h2>Hakkında</h2>
          <p className="pre">{owner.bio}</p>
        </section>
      )}
      {owner.listings.length > 0 && (
        <section>
          <h2>Karavanları</h2>
          <ul className="listings">
            {owner.listings.map((item) => (
              <ListingCard key={item.id} item={item} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
