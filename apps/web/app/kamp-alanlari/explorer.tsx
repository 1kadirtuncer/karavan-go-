"use client";

import { AMENITIES, type Amenity, type Campsite } from "@karavan/shared";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CampsiteMap } from "@/components/map";

export function Explorer({ sites }: { sites: Campsite[] }) {
  const [wanted, setWanted] = useState<Amenity[]>([]);
  const shown = useMemo(() => sites.filter((s) => wanted.every((a) => s.amenities.includes(a))), [sites, wanted]);
  const offered = Object.entries(AMENITIES).filter(([key]) => sites.some((s) => s.amenities.includes(key as Amenity)));

  return (
    <div className="stack">
      {offered.length > 0 && (
        <fieldset className="filters">
          <legend>İmkânlar</legend>
          <div>
            {offered.map(([key, label]) => (
              <label key={key} className="check">
                <input
                  type="checkbox"
                  checked={wanted.includes(key as Amenity)}
                  onChange={(e) =>
                    setWanted((now) => (e.target.checked ? [...now, key as Amenity] : now.filter((a) => a !== key)))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <CampsiteMap sites={shown} />
      {shown.length === 0 && <p>{sites.length ? "Bu imkânların hepsine sahip kamp alanı yok." : "Henüz anlaşmalı kamp alanı yok."}</p>}
      <ul className="listings">
        {shown.map((site) => (
          <li key={site.id}>
            <Link href={`/kamp-alanlari/${site.id}`} className="listing">
              {site.photos[0] ? <img src={site.photos[0].url} alt="" loading="lazy" /> : <div className="no-photo">Fotoğraf yok</div>}
              <div>
                <h2>{site.name}</h2>
                <p className="meta">
                  {site.district}, {site.city}
                </p>
                <p>
                  <span className="badge ok">%{site.discountPercent} indirim</span>
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
