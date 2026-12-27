import { CITY_NAMES, FEATURES, type ListingCard as Card, today, VEHICLE_TYPES } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { type Params, queryString } from "@/lib/server-api";

export const metadata: Metadata = { title: "Kiralık karavanlar" };

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

interface Results {
  items: Card[];
  total: number;
  page: number;
  pages: number;
}

export default async function Page({ searchParams }: PageProps<"/ilanlar">) {
  const params: Params = await searchParams;
  const res = await fetch(`${apiUrl}/api/v1/listings${queryString(params)}`, { cache: "no-store" });
  const body = await res.json();
  const results = res.ok ? (body as Results) : null;
  const one = (k: string) => [params[k]].flat()[0] ?? "";
  const has = (k: string, v: string) => [params[k]].flat().includes(v);
  const dates = one("from") && one("to") ? queryString({ from: one("from"), to: one("to") }) : "";
  const box = (name: string, value: string, label: string) => (
    <label className="check" key={`${name}-${value}`}>
      <input type="checkbox" name={name} value={value} defaultChecked={has(name, value)} />
      <span>{label}</span>
    </label>
  );
  const text = (name: string, label: string, type: string, extra: object = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} defaultValue={one(name)} {...extra} />
    </div>
  );

  return (
    <div className="search">
      <form className="filters card" action="/ilanlar">
        <div className="field">
          <label htmlFor="city">İl</label>
          <select id="city" name="city" defaultValue={one("city")}>
            <option value="">Tüm Türkiye</option>
            {CITY_NAMES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        {text("radiusKm", "İl merkezine uzaklık (km)", "number", { min: 0, max: 500, placeholder: "yalnızca bu il" })}
        <div className="row dates">
          {text("from", "Alış", "date", { min: today() })}
          {text("to", "İade", "date", { min: today() })}
        </div>
        {text("guests", "Kişi sayısı", "number", { min: 1, max: 12 })}
        <div className="row">
          {text("minPrice", "En az (TL/gün)", "number", { min: 0 })}
          {text("maxPrice", "En çok (TL/gün)", "number", { min: 0 })}
        </div>
        <details open={Boolean(params.type || params.feature || params.licenseB || params.solar || params.automatic)}>
          <summary>Tip ve donanım</summary>
          {Object.entries(VEHICLE_TYPES).map(([v, label]) => box("type", v, label))}
          <hr />
          {Object.entries(FEATURES).map(([v, label]) => box("feature", v, label))}
          {box("solar", "true", "Güneş paneli")}
          {box("automatic", "true", "Otomatik vites")}
          {box("licenseB", "true", "B ehliyetle kullanılabilir")}
        </details>
        <div className="field">
          <label htmlFor="sort">Sıralama</label>
          <select id="sort" name="sort" defaultValue={one("sort")}>
            <option value="">En yeni</option>
            <option value="price">En düşük ücret</option>
            <option value="rating">En yüksek puan</option>
          </select>
        </div>
        <button type="submit" className="button">
          Ara
        </button>
        <Link href="/ilanlar">Filtreleri temizle</Link>
      </form>
      <section>
        <h1>Kiralık karavanlar</h1>
        {!results ? (
          <p className="alert" role="alert">
            {body.error.message}
          </p>
        ) : results.items.length === 0 ? (
          <p className="note">Bu aramaya uyan karavan yok. Tarihleri veya filtreleri genişletmeyi deneyin.</p>
        ) : (
          <>
            <p className="meta">{results.total} karavan</p>
            <ul className="listings">
              {results.items.map((item) => (
                <ListingCard key={item.id} item={item} query={dates} />
              ))}
            </ul>
            <p className="actions">
              {results.page > 1 && (
                <Link href={`/ilanlar${queryString(params, { page: String(results.page - 1) })}`}>‹ Önceki sayfa</Link>
              )}
              {results.page < results.pages && (
                <Link href={`/ilanlar${queryString(params, { page: String(results.page + 1) })}`}>Sonraki sayfa ›</Link>
              )}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
