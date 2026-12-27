import { type CampDesk, formatDate } from "@karavan/shared";
import type { Metadata } from "next";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { Desk } from "./desk";

export const metadata: Metadata = { title: "İndirim doğrulama" };

export default async function Page({ searchParams }: PageProps<"/dogrulama">) {
  const code = [(await searchParams).kod].flat()[0] ?? "";
  // QR ile gelen işletme giriş yapınca kod kaybolmasın.
  await requireMe(code ? `/dogrulama?kod=${encodeURIComponent(code)}` : "/dogrulama");
  const desks = await get<CampDesk[]>("/camp/desks");
  const open = desks.filter((d) => d.open);
  return (
    <div className="narrow stack">
      <h1>İndirim doğrulama</h1>
      {open.length ? (
        <Desk desks={open} code={code} />
      ) : (
        <p>Bu ekran anlaşmalı kamp alanı işletmeleri içindir. Hesabınıza tanımlı, yayında bir kamp alanı yok.</p>
      )}
      {desks.map((d) => (
        <section key={d.id}>
          <h2>{d.name}: son kayıtlar</h2>
          {d.uses.length === 0 && <p className="meta">Henüz kayıt yok.</p>}
          <ul>
            {d.uses.map((u) => (
              <li key={`${u.vehicleCode}-${u.usedOn}`}>
                {formatDate(u.usedOn)} · {u.vehicleCode} · %{u.discountPercent}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
