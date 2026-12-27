import type { ReactNode } from "react";

/** Hukukçu onayından geçmemiş yasal metinlerin ortak çerçevesi. Onaylanınca uyarı ve [köşeli] alanlar kaldırılır. */
export function LegalDraft({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="medium stack">
      <h1>{title}</h1>
      <p className="alert">
        Bu metin taslaktır ve henüz hukukçu onayından geçmemiştir. Köşeli parantezli alanlar doldurulmalıdır.
      </p>
      {children}
    </article>
  );
}
