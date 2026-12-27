import { AMENITIES, type Campsite } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { CampsiteMap } from "@/components/map";
import { get } from "@/lib/server-api";

export const metadata: Metadata = { title: "Kamp alanı" };

export default async function Page({ params }: PageProps<"/kamp-alanlari/[id]">) {
  const { id } = await params;
  const site = await get<Campsite>(`/campsites/${encodeURIComponent(id)}`);
  return (
    <article className="medium stack">
      <p className="meta">
        <Link href="/kamp-alanlari">‹ Kamp alanları</Link>
      </p>
      <h1>{site.name}</h1>
      <p>
        <span className="badge ok">Karavan kiracılarına %{site.discountPercent} indirim</span> {site.district}, {site.city}
      </p>
      {site.photos.length > 0 && (
        <ul className="photos">
          {site.photos.map((p, i) => (
            <li key={p.name}>
              <a href={p.url} target="_blank">
                <img src={p.url} alt={`${site.name}, fotoğraf ${i + 1}`} />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="pre">{site.description}</p>
      {site.amenities.length > 0 && (
        <ul className="chips">
          {site.amenities.map((a) => (
            <li key={a}>{AMENITIES[a]}</li>
          ))}
        </ul>
      )}
      {site.phone && (
        <p>
          Telefon: <a href={`tel:${site.phone.replace(/\s/g, "")}`}>{site.phone}</a>
        </p>
      )}
      <CampsiteMap sites={[site]} />
      <p>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${site.latitude},${site.longitude}`} target="_blank" rel="noreferrer">
          Yol tarifi al
        </a>
      </p>
    </article>
  );
}
