import type { Metadata } from "next";

export const metadata: Metadata = { title: "Üyelik sözleşmesi" };

export default function Page() {
  return (
    <div className="narrow">
      <h1>Üyelik sözleşmesi</h1>
      <p className="alert">
        Bu metin henüz hazırlanmadı. Uygulama üye kabul etmeye başlamadan önce bir hukukçunun yazdığı metin buraya
        konulmalı.
      </p>
    </div>
  );
}
