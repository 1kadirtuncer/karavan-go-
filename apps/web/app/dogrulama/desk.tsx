"use client";

import { type CampCheck, type CampDesk, formatDate, normalizeVehicleCode } from "@karavan/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Form, Select } from "@/components/form";
import { api } from "@/lib/api";

export function Desk({ desks, code }: { desks: CampDesk[]; code: string }) {
  const router = useRouter();
  // QR ile gelen uzun imzalı kod yazı alanında gösterilmez.
  const scanned = code !== "" && !normalizeVehicleCode(code);
  const [found, setFound] = useState<(CampCheck & { campsiteId: string }) | null>(null);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (!found) return;
    setBusy(true);
    const res = await api("POST", "/camp/uses", { campsiteId: found.campsiteId, code: found.token });
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    setDone(`${found.vehicleCode} için %${found.discountPercent} indirim kaydedildi.`);
    setFound(null);
    router.refresh();
  }

  return (
    <>
      <Form
        button="Kontrol et"
        submit={async (data) => {
          setFound(null);
          setDone("");
          setError("");
          const campsiteId = String(data.get("campsiteId"));
          const res = await api<CampCheck>("POST", "/camp/check", { campsiteId, code: data.get("code") });
          if (!res.ok) return res.error;
          setFound({ ...res.data, campsiteId });
          return null;
        }}
      >
        {(formError) => (
          <>
            <Select label="Kamp alanı" name="campsiteId" options={desks.map((d) => [d.id, d.name] as const)} error={formError} />
            {scanned ? (
              <>
                <input type="hidden" name="code" value={code} />
                <p>
                  QR kodu okundu. <Link href="/dogrulama">Araç numarasıyla sorgula</Link>
                </p>
              </>
            ) : (
              <Field
                key="numara"
                label="Araç numarası"
                name="code"
                defaultValue={code}
                placeholder="KRV-0042"
                autoComplete="off"
                hint="Karavanın üstündeki numara. QR kodunu telefon kamerasıyla okutursanız kendiliğinden dolar."
                error={formError}
              />
            )}
          </>
        )}
      </Form>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}
      {found && (
        <section className="card">
          <p className="vehicle-code">{found.vehicleCode}</p>
          <p>
            Kiracı: {found.renter} · {formatDate(found.from)} – {formatDate(found.to)}
          </p>
          <p>İndirim: %{found.discountPercent}</p>
          <p>Karavandaki numaranın ve kiracının adının bunlarla uyuştuğunu kontrol edin.</p>
          {found.usedToday ? (
            <p className="alert">Bu kiralama için bugün indirim zaten kaydedildi.</p>
          ) : (
            <button type="button" className="button" disabled={busy} onClick={apply}>
              İndirimi uygula
            </button>
          )}
        </section>
      )}
    </>
  );
}
