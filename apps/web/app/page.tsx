import { CITY_NAMES, type ListingCard as Card, today, VEHICLE_TYPES } from "@karavan/shared";
import { BadgeCheck, Bot, Camera, Caravan, Leaf, Mountain, Search, ShieldCheck, Sunset, Tent, Trees, Waves } from "lucide-react";
import Link from "next/link";
import { Faq } from "@/components/faq";
import { ListingCard } from "@/components/listing-card";
import { Scenery } from "@/components/scenery";
import { RENTER_STEPS, Steps } from "@/components/steps";
import { getMe } from "@/lib/session";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

/** İlan araması. API yanıt vermezse null döner, ana sayfa yine açılır. */
async function search(query: string): Promise<{ items: Card[]; total: number } | null> {
  try {
    const res = await fetch(`${apiUrl}/api/v1/listings?${query}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as { items: Card[]; total: number }) : null;
  } catch {
    return null;
  }
}

const count = async (key: string, value: string) => (await search(`${key}=${encodeURIComponent(value)}`))?.total;

const POPULAR = [
  ["Muğla'da campervan", `/ilanlar?city=${encodeURIComponent("Muğla")}&type=campervan`],
  ["B ehliyetle", "/ilanlar?licenseB=true"],
  ["Evcil hayvan dostu", "/ilanlar?feature=petsAllowed"],
  ["Güneş panelli", "/ilanlar?solar=true"],
];

const PLACES = [
  { city: "Antalya", Icon: Waves, text: "Deniz ve çam kokusu", tone: "sea" },
  { city: "Muğla", Icon: Sunset, text: "Koylar ve gün batımı", tone: "sunset" },
  { city: "Nevşehir", Icon: Mountain, text: "Balonların altında uyan", tone: "clay" },
  { city: "Rize", Icon: Trees, text: "Yaylalar ve bulutlar", tone: "forest" },
];

export default async function Home() {
  const [me, best, types, places] = await Promise.all([
    getMe(),
    search("sort=rating"),
    Promise.all(Object.entries(VEHICLE_TYPES).map(async ([type, label]) => ({ type, label, total: await count("type", type) }))),
    Promise.all(PLACES.map(async (p) => ({ ...p, total: await count("city", p.city) }))),
  ]);
  const items = best?.items.slice(0, 3) ?? [];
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
            <Link href="/ev-sahibi-ol" className="button light">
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
        <div className="field">
          <label htmlFor="guests">Kişi</label>
          <select id="guests" name="guests" defaultValue="">
            <option value="">Farketmez</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n} kişi
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="button">
          <Search size={18} aria-hidden="true" /> Karavan ara
        </button>
      </form>

      <div className="popular">
        <span>Popüler:</span>
        {POPULAR.map(([label, href]) => (
          <Link key={label} href={href as string}>
            {label}
          </Link>
        ))}
      </div>

      <section className="section">
        <h2 className="section-title">Karavan tipine göre</h2>
        <ul className="types">
          {types.map((t) => (
            <li key={t.type}>
              <Link href={`/ilanlar?type=${t.type}`} className="card">
                <Caravan size={26} aria-hidden="true" />
                <strong>{t.label}</strong>
                {t.total !== undefined && <span className="meta">{t.total} ilan</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2 className="section-title">Rotanı seç</h2>
        <ul className="places">
          {places.map((p) => (
            <li key={p.city}>
              <Link href={`/ilanlar?city=${encodeURIComponent(p.city)}`} className={`place ${p.tone}`}>
                <p.Icon className="watermark" size={88} strokeWidth={1.5} aria-hidden="true" />
                <strong>{p.city}</strong>
                <span>{p.text}</span>
                {p.total !== undefined && <span className="place-count">{p.total} ilan</span>}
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
            <p>Kira bedeli, teslimden 24 saat sonrasına kadar ödeme kuruluşunda bekler.</p>
          </li>
          <li className="card feature orange">
            <span className="icon" aria-hidden="true">
              <BadgeCheck size={28} />
            </span>
            <h3>Onaylı sahip ve araç</h3>
            <p>Yayınlanan her karavanın sahibi ve ruhsatı onaydan geçer, araca KRV numarası verilir.</p>
          </li>
          <li className="card feature yellow">
            <span className="icon" aria-hidden="true">
              <Camera size={28} />
            </span>
            <h3>Fotoğraflı teslim</h3>
            <p>Teslimde araç fotoğraflanır; teslim ve iade 6 haneli kodla kayda geçer.</p>
          </li>
          <li className="card feature green">
            <span className="icon" aria-hidden="true">
              <Tent size={28} />
            </span>
            <h3>İndirimli kamp</h3>
            <p>Kiralamanız süresince <Link href="/kamp-alanlari">anlaşmalı kamp alanlarında</Link> indirimden yararlanırsınız.</p>
          </li>
          <li className="card feature orange">
            <span className="icon" aria-hidden="true">
              <Bot size={28} />
            </span>
            <h3>Türkçe asistan</h3>
            <p>Aklına takılanı <Link href="/asistan">asistana</Link> sor, sana uygun karavanı bulsun.</p>
          </li>
        </ul>
      </section>

      <section className="section">
        <h2 className="section-title">Üç adımda yola çık</h2>
        <Steps items={RENTER_STEPS} />
      </section>

      <section className="owner-band">
        <div>
          <h2>Karavanın kapıda mı bekliyor?</h2>
          <p>İlan ücretsiz, komisyon yok: kira bedelinin tamamı sana kalır.</p>
        </div>
        <div className="actions">
          <Link href={me ? "/karavanlarim/yeni" : "/kayit"} className="button">
            Ücretsiz ilan ver
          </Link>
          <Link href="/ev-sahibi-ol" className="button light">
            Ne kadar kazanırım?
          </Link>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Sık sorulanlar</h2>
        <Faq />
      </section>
    </>
  );
}
