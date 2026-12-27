import {
  DOCUMENT_KINDS,
  type DocumentInfo,
  LISTING_STATUS_LABELS,
  type OwnerVehicle,
  VEHICLE_STATUS_LABELS,
  VEHICLE_TYPES,
} from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Documents } from "@/components/documents";
import { Upload } from "@/components/upload";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { PayoutForm } from "./payout-form";

export const metadata: Metadata = { title: "Karavanlarım" };

export default async function Page() {
  const me = await requireMe("/karavanlarim");
  const [vehicles, documents, payout] = await Promise.all([
    get<OwnerVehicle[]>("/me/vehicles"),
    get<DocumentInfo[]>("/me/documents"),
    get<{ account: { ibanLast4: string; active: boolean } | null; test: boolean }>("/me/payout-account"),
  ]);
  return (
    <div className="medium stack">
      <h1>Karavanlarım</h1>
      {!me.phoneVerified && (
        <p className="alert">
          İlan yayınlamak için <Link href="/telefon-dogrula">telefonunuzu doğrulayın</Link>.
        </p>
      )}
      {vehicles.map((v) => (
        <Link key={v.id} href={`/karavanlarim/${v.id}`} className="card row-link">
          <h2>
            {v.brand} {v.model} · {v.plate}
          </h2>
          <p>
            {VEHICLE_TYPES[v.type]} · {v.code ?? "Araç numarası onayda verilir"} ·{" "}
            <span className={v.status === "approved" ? "badge ok" : "badge"}>{VEHICLE_STATUS_LABELS[v.status]}</span>
            {v.listing && ` İlan: ${LISTING_STATUS_LABELS[v.listing.status]}`}
          </p>
        </Link>
      ))}
      <p>
        <Link href="/karavanlarim/yeni" className="button">
          Karavan ekle
        </Link>
      </p>
      <section className="card">
        <h2>Kimlik belgesi</h2>
        <Documents items={documents} />
        <Upload
          path="/me/documents"
          label="Kimlik kartının fotoğrafı veya PDF"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          kinds={[["identity", DOCUMENT_KINDS.identity]]}
        />
      </section>
      <section className="card">
        <h2>Ödeme alacağınız hesap</h2>
        {payout.account && <p>Kayıtlı IBAN: •••• {payout.account.ibanLast4}</p>}
        <p className="hint">
          Kimlik numaranız ve adresiniz ödeme kuruluşuna iletilir, burada saklanmaz.
          {payout.test && " Deneme sürümü: bilgiler henüz gerçek bir kuruluşa gönderilmiyor."}
        </p>
        <PayoutForm />
      </section>
    </div>
  );
}
