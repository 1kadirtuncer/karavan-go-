"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="narrow">
      <h1>Sayfa açılamadı</h1>
      <p>{process.env.NODE_ENV === "development" ? error.message : "Bilgileri kontrol edip yeniden deneyin."}</p>
      <button type="button" className="button" onClick={reset}>
        Yeniden dene
      </button>
    </div>
  );
}
