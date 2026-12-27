"use client";

import { type CampCard, formatDate } from "@karavan/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export function Cards({ initial }: { initial: CampCard[] }) {
  const [cards, setCards] = useState(initial);
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = async () => {
      const res = await api<CampCard[]>("GET", "/me/camp-card");
      setError(res.ok ? "" : "Kart yenilenemedi. Bağlantınızı kontrol edin.");
      if (res.ok) setCards(res.data);
    };
    const timer = setInterval(refresh, 30_000);
    // Telefon kilidi açılınca bayat kod gösterilmesin.
    const onShow = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);

  return (
    <>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {cards.map((c) => (
        <section key={c.bookingId} className="card">
          <p className="vehicle-code">{c.vehicleCode}</p>
          <img className="qr" src={c.qr} alt="İndirim QR kodu" />
          <p>{c.listingTitle}</p>
          <p>
            {formatDate(c.from)} – {formatDate(c.to)} arasında geçerli
          </p>
        </section>
      ))}
    </>
  );
}
