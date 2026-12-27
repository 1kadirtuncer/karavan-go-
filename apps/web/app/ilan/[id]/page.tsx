import {
  type CalendarEntry,
  FEATURES,
  formatTL,
  FUELS,
  type ListingDetail,
  type ReviewPage,
  TRANSMISSIONS,
  VEHICLE_TYPES,
} from "@karavan/shared";
import Link from "next/link";
import { Action } from "@/components/action";
import { Calendar } from "@/components/calendar";
import { rating, Reviews } from "@/components/reviews";
import { get } from "@/lib/server-api";
import { getMe } from "@/lib/session";
import { ContactForm } from "./contact-form";
import { QuoteBox } from "./quote-box";

export default async function Page({ params, searchParams }: PageProps<"/ilan/[id]">) {
  const { id } = await params;
  const { from, to, yorum } = await searchParams;
  const path = encodeURIComponent(id);
  const listing = await get<ListingDetail>(`/listings/${path}`);
  const reviewsPage = Math.max(1, Number.parseInt(String(yorum), 10) || 1);
  const [calendar, reviews, me] = await Promise.all([
    get<CalendarEntry[]>(`/listings/${path}/calendar`),
    get<ReviewPage>(`/listings/${path}/reviews?page=${reviewsPage}`),
    getMe(),
  ]);
  const { specs } = listing;
  const rows = [
    ["Araç", `${listing.brand} ${listing.model}, ${listing.modelYear}`],
    ["Gereken ehliyet", listing.license],
    ["Yatak", String(specs.beds)],
    ["Yolcu koltuğu", specs.seats],
    ["Vites", specs.transmission && TRANSMISSIONS[specs.transmission]],
    ["Yakıt", specs.fuel && FUELS[specs.fuel]],
    ["Temiz su", specs.freshWaterL && `${specs.freshWaterL} L`],
    ["Gri su", specs.greyWaterL && `${specs.greyWaterL} L`],
    ["Güneş paneli", specs.solarW && `${specs.solarW} W`],
    ["Akü", specs.batteryAh && `${specs.batteryAh} Ah`],
  ].filter(([, v]) => v);
  const features = Object.entries(FEATURES).filter(([k]) => specs[k as keyof typeof FEATURES]);

  return (
    <article className="detail">
      {listing.status !== "published" && <p className="alert">Bu ilan yayında değil; yalnızca siz görüyorsunuz.</p>}
      <p className="meta">
        {listing.vehicleCode} {listing.vehicleCode && "·"} {VEHICLE_TYPES[listing.type]} · {listing.district},{" "}
        {listing.city}
      </p>
      <h1>{listing.title}</h1>
      <p className="meta">
        <a href="#yorumlar">{rating(listing.ratingAverage, listing.ratingCount)}</a>
      </p>
      <div className="gallery">
        {listing.photos.map((p, i) => (
          <a key={p.id} href={p.url} target="_blank">
            <img src={p.url} alt={`${listing.title}, fotoğraf ${i + 1}`} />
          </a>
        ))}
      </div>
      <div className="columns">
        <div className="stack">
          <section>
            <h2>Açıklama</h2>
            <p className="pre">{listing.description}</p>
          </section>
          <section>
            <h2>Özellikler</h2>
            <dl>
              {rows.map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {features.length > 0 && (
              <ul className="chips">
                {features.map(([k, label]) => (
                  <li key={k}>{label}</li>
                ))}
              </ul>
            )}
          </section>
          {listing.rules && (
            <section>
              <h2>Kurallar</h2>
              <p className="pre">{listing.rules}</p>
            </section>
          )}
          <section>
            <h2>Müsaitlik</h2>
            <Calendar entries={calendar} />
          </section>
          <section id="yorumlar">
            <h2>Yorumlar</h2>
            <p>{rating(listing.ratingAverage, listing.ratingCount)}</p>
            <Reviews data={reviews} page={reviewsPage} href={(n) => `/ilan/${listing.id}?yorum=${n}#yorumlar`} />
          </section>
        </div>
        <aside className="stack">
          <div className="card">
            <p className="price">
              <strong>{formatTL(listing.dailyPrice)}</strong> / gün
            </p>
            <p>En az {listing.minDays} gün.</p>
            {listing.depositInfo !== null && listing.depositInfo > 0 && (
              <p>Sahibin belirttiği depozito: {formatTL(listing.depositInfo)}. Uygulama depozito tahsil etmez.</p>
            )}
            <QuoteBox
              id={listing.id}
              from={[from].flat()[0]}
              to={[to].flat()[0]}
              license={listing.license}
              booking={
                me?.id === listing.owner.id || listing.status !== "published"
                  ? "own"
                  : !me
                    ? "login"
                    : me.phoneVerified
                      ? "open"
                      : "phone"
              }
            />
          </div>
          <div className="card">
            <h2>
              <Link href={`/sahip/${listing.owner.id}`}>{listing.owner.name}</Link>
            </h2>
            <p>{listing.owner.verified ? "Kimliği doğrulandı" : "Kimlik doğrulaması bekliyor"}</p>
            {me?.id !== listing.owner.id &&
              (listing.conversationId ? (
                <p>
                  <Link href={`/mesajlar/${listing.conversationId}`}>Sohbete git</Link>
                </p>
              ) : listing.status !== "published" ? null : !me ? (
                <p>
                  <Link href={`/giris?devam=${encodeURIComponent(`/ilan/${listing.id}`)}`}>Mesaj göndermek için giriş yapın</Link>
                </p>
              ) : me.phoneVerified ? (
                <ContactForm listingId={listing.id} />
              ) : (
                <p>
                  <Link href="/telefon-dogrula">Mesaj göndermek için telefonunuzu doğrulayın</Link>
                </p>
              ))}
          </div>
          {me && (
            <Action method={listing.favorite ? "DELETE" : "PUT"} path={`/me/favorites/${listing.id}`}>
              {listing.favorite ? "♥ Favorilerden çıkar" : "♡ Favorilere ekle"}
            </Action>
          )}
        </aside>
      </div>
    </article>
  );
}
