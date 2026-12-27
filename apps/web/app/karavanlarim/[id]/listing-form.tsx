"use client";

import { CITY_NAMES, FEATURES, FUELS, type ListingDetail, TRANSMISSIONS } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Field, Form, Select, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function ListingForm({ vehicleId, listing }: { vehicleId: string; listing: ListingDetail | null }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const specs = listing?.specs;

  async function submit(data: FormData) {
    setSaved(false);
    const body = Object.fromEntries(data);
    const res = listing
      ? await api("PATCH", `/listings/${listing.id}`, body)
      : await api("POST", "/listings", { ...body, vehicleId });
    if (!res.ok) return res.error;
    setSaved(true);
    router.refresh();
    return null;
  }

  return (
    <Form submit={submit} button={listing ? "İlanı kaydet" : "İlan oluştur"}>
      {(error) => {
        const number = (name: string, label: string, value: number | null | undefined) => (
          <Field label={label} name={name} inputMode="numeric" defaultValue={value ?? ""} error={error} />
        );
        return (
          <>
            <Field label="Başlık" name="title" defaultValue={listing?.title} error={error} />
            <TextArea label="Açıklama" name="description" defaultValue={listing?.description} error={error} />
            <div className="row">
              {number("dailyPrice", "Günlük ücret (TL)", listing && listing.dailyPrice / 100)}
              {number("minDays", "En az gün", listing?.minDays ?? 1)}
            </div>
            {number(
              "depositInfo",
              "Depozito (TL, yalnızca bilgi için)",
              listing?.depositInfo == null ? null : listing.depositInfo / 100,
            )}
            <div className="row">
              <Select
                label="İl"
                name="city"
                empty="Seçin"
                options={CITY_NAMES.map((c) => [c, c] as const)}
                defaultValue={listing?.city}
                error={error}
              />
              <Field label="İlçe" name="district" defaultValue={listing?.district} error={error} />
            </div>
            <div className="row">
              {number("beds", "Yatak sayısı", specs?.beds)}
              {number("seats", "Yolcu koltuğu", specs?.seats)}
            </div>
            <div className="row">
              <Select
                label="Vites"
                name="transmission"
                empty="Yok / belirtilmedi"
                options={Object.entries(TRANSMISSIONS)}
                defaultValue={specs?.transmission ?? ""}
                error={error}
              />
              <Select
                label="Yakıt"
                name="fuel"
                empty="Yok / belirtilmedi"
                options={Object.entries(FUELS)}
                defaultValue={specs?.fuel ?? ""}
                error={error}
              />
            </div>
            <div className="row">
              {number("freshWaterL", "Temiz su (L)", specs?.freshWaterL)}
              {number("greyWaterL", "Gri su (L)", specs?.greyWaterL)}
            </div>
            <div className="row">
              {number("solarW", "Güneş paneli (W)", specs?.solarW)}
              {number("batteryAh", "Akü (Ah)", specs?.batteryAh)}
            </div>
            <div className="row">
              {Object.entries(FEATURES).map(([name, label]) => (
                <Check key={name} name={name} defaultChecked={specs?.[name as keyof typeof FEATURES]} error={error}>
                  {label}
                </Check>
              ))}
            </div>
            <TextArea label="Kiralama kuralları" name="rules" defaultValue={listing?.rules} error={error} />
            {saved && (
              <p className="success" role="status">
                Kaydedildi.
              </p>
            )}
          </>
        );
      }}
    </Form>
  );
}
