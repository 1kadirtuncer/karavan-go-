import { formatTL, type ListingCard as Card, VEHICLE_TYPES } from "@karavan/shared";
import Link from "next/link";

export function ListingCard({ item, query = "" }: { item: Card; query?: string }) {
  return (
    <li>
      <Link href={`/ilan/${item.id}${query}`} className="listing">
        {item.coverUrl ? <img src={item.coverUrl} alt="" loading="lazy" /> : <div className="no-photo">Fotoğraf yok</div>}
        <div>
          <p className="meta">
            {item.vehicleCode} · {VEHICLE_TYPES[item.type]}
          </p>
          <h2>{item.title}</h2>
          <p className="meta">
            {item.district}, {item.city}
            {item.distanceKm ? ` · merkeze ${item.distanceKm} km` : ""} · {item.beds} yatak
          </p>
          <p className="meta">
            {item.ratingCount ? `★ ${item.ratingAverage?.toLocaleString("tr-TR")} (${item.ratingCount} yorum)` : "Henüz yorum yok"}
          </p>
          <p>
            <strong>{formatTL(item.dailyPrice)}</strong> / gün
            {item.total !== null && <span className="meta"> · toplam {formatTL(item.total)}</span>}
          </p>
        </div>
      </Link>
    </li>
  );
}
