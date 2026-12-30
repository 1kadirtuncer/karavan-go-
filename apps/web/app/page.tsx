import { CITY_NAMES, type ListingCard as Card, today } from "@karavan/shared";
import { Caravan, Leaf, Mountain, Search, ShieldCheck, Sunset, Tent, Trees, Waves } from "lucide-react";
import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { Scenery } from "@/components/scenery";
import { getMe } from "@/lib/session";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

/** En yüksek puanlı birkaç ilan. API yanıt vermezse bölüm gösterilmez, ana sayfa yine açılır. */
async function featured(): Promise<Card[]> {
  try {
    const res = await fetch(`${apiUrl}/api/v1/listings?sort=rating`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as { items: Card[] }).items.slice(0, 3) : [];
  } catch {
    return [];
  }
}

const PLACES = [
  { city: "Antalya", Icon: Waves, text: "Deniz ve çam kokusu", tone: "sea" },
  { city: "Muğla", Icon: Sunset, text: "Koylar ve gün batımı", tone: "sunset" },
  { city: "Nevşehir", Icon: Mountain, text: "Balonların altında uyan", tone: "clay" },
  { city: "Rize", Icon: Trees, text: "Yaylalar ve bulutlar", tone: "forest" },
];

export default async function Home() {
  const [me, items] = await Promise.all([getMe(), featured()]);
  return (
    <>
      <section className="hero">
        <Scenery />
        <div className="hero-text">
          <p className="eyebrow">
            <Leaf size={16} aria-hidden="true" /> Yola çıkma zamanı
          </p>
          <h1>Karavanı doğrudan sahibinden kiralayın</h1>
          <p>
            Ödemeniz karavanı teslim alana kadar güvende bekler. Platform komisyonu yok: kira bedelinin tamamı karavan
            sahibine gider.
          </p>
          <div className="actions">
            <Link href="/ilanlar" className="button">
              Karavanları gör
            </Link>
            <Link href="/asistan" className="button light">
              Asistana sor
            </Link>
            <Link href={me ? "/karavanlarim" : "/kayit"} className="button light">
              Karavanını kiraya ver
            </Link>
          </div>
        </div>
      </section>

      <form className="quick-search" action="/ilanlar">
        <div className="field">
          <label htmlFor="city">Nereye?</label>
          <select id="city" name="city" defaultValue="">
            <option value="">Tüm Türkiye</option>
            {CITY_NAMES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">Alış</label>
          <input id="from" name="from" type="date" min={today()} />
        </div>
        <div className="field">
          <label htmlFor="to">İade</label>
          <input id="to" name="to" type="date" min={today()} />
        </div>
        <button type="submit" className="button">
          <Search size={18} aria-hidden="true" /> Karavan ara
        </button>
      </form>

      <section className="section">
        <h2 className="section-title">Rotanı seç</h2>
        <ul className="places">
          {PLACES.map((p) => (
            <li key={p.city}>
              <Link href={`/ilanlar?city=${encodeURIComponent(p.city)}`} className={`place ${p.tone}`}>
                <p.Icon className="watermark" size={88} strokeWidth={1.5} aria-hidden="true" />
                <strong>{p.city}</strong>
                <span>{p.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {items.length > 0 && (
        <section className="section">
          <h2 className="section-title">Öne çıkan karavanlar</h2>
          <ul className="listings">
            {items.map((item) => (
              <ListingCard key={item.id} item={item} />
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <h2 className="section-title">İçin rahat olsun</h2>
        <ul className="steps">
          <li className="card feature green">
            <span className="icon" aria-hidden="true">
              <ShieldCheck size={28} />
            </span>
            <h3>Paran Güvende</h3>
            <p>Kira bedeli, teslim onaylanana kadar ödeme kuruluşunun korumalı hesabında tutulur.</p>
          </li>
          <li className="card feature orange">
            <span className="icon" aria-hidden="true">
              <Caravan size={28} />
            </span>
            <h3>Numaralı karavanlar</h3>
            <p>Onaylanan her karavana KRV ile başlayan bir araç numarası verilir.</p>
          </li>
          <li className="card feature yellow">
            <span className="icon" aria-hidden="true">
              <Tent size={28} />
            </span>
            <h3>İndirimli kamp</h3>
            <p>
              Kiralamanız süresince <Link href="/kamp-alanlari">anlaşmalı kamp alanlarında</Link> indirimden
              yararlanırsınız.
            </p>
          </li>
        </ul>
      </section>

      <section className="owner-band">
        <div>
          <h2>Karavanın kapıda mı bekliyor?</h2>
          <p>Boş durduğu günlerde kiraya ver, kira bedelinin tamamı sana kalsın.</p>
        </div>
        <Link href={me ? "/karavanlarim" : "/kayit"} className="button">
          Hemen ilan ver
        </Link>
      </section>
    </>
  );
}
