import { formatTL, type ListingCard as Card, VEHICLE_TYPES } from "@karavan/shared";
import { BedDouble, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { rating } from "./reviews";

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
          <p className="meta with-icon">
            <MapPin size={15} aria-hidden="true" />
            {item.district}, {item.city}
            {item.distanceKm ? ` · merkeze ${item.distanceKm} km` : ""}
          </p>
          <p className="meta with-icon">
            <BedDouble size={15} aria-hidden="true" />
            {item.beds} yatak
          </p>
          <p className="meta with-icon">
            {item.ratingCount > 0 && <Star size={15} className="star" aria-hidden="true" />}
            {rating(item.ratingAverage, item.ratingCount).replace("★ ", "")}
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
