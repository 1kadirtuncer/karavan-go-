"use client";

import { formatTL, type Quote, today } from "@karavan/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequestForm } from "./request-form";

export function QuoteBox({
  id,
  booking,
  license,
  ...initial
}: {
  id: string;
  from?: string;
  to?: string;
  license: string;
  /** Talep formu yalnızca kiralayabilecek üyeye gösterilir; diğerlerine nedeni. */
  booking: "open" | "login" | "phone" | "own";
}) {
  const [from, setFrom] = useState(initial.from ?? "");
  const [to, setTo] = useState(initial.to ?? "");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setQuote(null);
    setError("");
    if (!from || !to) return;
    const abort = new AbortController();
    fetch(`/api/v1/listings/${id}/quote?from=${from}&to=${to}`, { signal: abort.signal })
      .then(async (res) => {
        const body = await res.json();
        if (res.ok) setQuote(body as Quote);
        else setError(body.error.message);
      })
      .catch(() => !abort.signal.aborted && setError("Fiyat hesaplanamadı."));
    return () => abort.abort();
  }, [id, from, to]);

  return (
    <div>
      <div className="row">
        <div className="field">
          <label htmlFor="alis">Alış</label>
          <input id="alis" type="date" min={today()} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="iade">İade</label>
          <input id="iade" type="date" min={from || today()} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <div role="status">
        {error && <p className="field-error">{error}</p>}
        {quote && (
          <>
            <p className="price">
              {quote.nights.length} gün: <strong>{formatTL(quote.total)}</strong>
            </p>
            <p className={quote.available ? "success" : "alert"}>{quote.reason ?? "Bu tarihlerde müsait."}</p>
          </>
        )}
      </div>
      {booking === "open" && quote?.available && <RequestForm listingId={id} from={from} to={to} license={license} />}
      {booking === "login" && (
        <p>
          <Link href={`/giris?devam=${encodeURIComponent(`/ilan/${id}`)}`}>Kiralamak için giriş yapın</Link>
        </p>
      )}
      {booking === "phone" && (
        <p>
          <Link href="/telefon-dogrula">Kiralamak için telefonunuzu doğrulayın</Link>
        </p>
      )}
      {booking !== "own" && (
        <p className="hint">
          Paran güvende: ödemeyi sahip kabul edince yaparsınız ve para teslimden sonraya kadar ödeme kuruluşunda bekler.
        </p>
      )}
    </div>
  );
}
