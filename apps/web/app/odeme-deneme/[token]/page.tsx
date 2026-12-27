import { formatTL } from "@karavan/shared";
import type { Metadata } from "next";
import { get } from "@/lib/server-api";
import { PayButton } from "./pay-button";

export const metadata: Metadata = { title: "Deneme ödemesi", robots: { index: false } };

/** Yalnızca deneme sürücüsünde çalışır; iyzico kullanılırken API bu adresi tanımaz. */
export default async function Page({ params }: PageProps<"/odeme-deneme/[token]">) {
  const { token } = await params;
  const { amount } = await get<{ amount: number }>(`/payments/test/${encodeURIComponent(token)}`);
  return (
    <div className="narrow stack">
      <h1>Deneme ödemesi</h1>
      <p className="alert">Bu sayfa gerçek bir ödeme formu değildir. Kart istenmez, para çekilmez.</p>
      <p>
        Tutar: <strong>{formatTL(amount)}</strong>
      </p>
      <PayButton token={token} />
    </div>
  );
}
