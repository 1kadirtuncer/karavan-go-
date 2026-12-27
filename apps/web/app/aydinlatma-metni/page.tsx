import type { Metadata } from "next";

export const metadata: Metadata = { title: "Aydınlatma metni" };

export default function Page() {
  return (
    <div className="narrow">
      <h1>Aydınlatma metni</h1>
      <p className="alert">
        Bu metin henüz hazırlanmadı. Uygulama üye kabul etmeye başlamadan önce bir hukukçunun yazdığı metin buraya
        konulmalı.
      </p>
    </div>
  );
}
