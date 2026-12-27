import { formatResponseTime, type OwnerProfile, type ReviewPage } from "@karavan/shared";
import type { Metadata } from "next";
import { ListingCard } from "@/components/listing-card";
import { rating, Reviews } from "@/components/reviews";
import { get } from "@/lib/server-api";

export const metadata: Metadata = { title: "Karavan sahibi" };

export default async function Page({ params, searchParams }: PageProps<"/sahip/[id]">) {
  const { id } = await params;
  const path = encodeURIComponent(id);
  const reviewsPage = Math.max(1, Number.parseInt(String((await searchParams).yorum), 10) || 1);
  const [owner, reviews] = await Promise.all([
    get<OwnerProfile>(`/owners/${path}`),
    get<ReviewPage>(`/owners/${path}/reviews?page=${reviewsPage}`),
  ]);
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
          <dd>{rating(owner.ratingAverage, owner.ratingCount)}</dd>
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
      {reviews.items.length > 0 && (
        <section id="yorumlar">
          <h2>Yorumlar</h2>
          <Reviews data={reviews} page={reviewsPage} href={(n) => `/sahip/${owner.id}?yorum=${n}#yorumlar`} />
        </section>
      )}
    </div>
  );
}
