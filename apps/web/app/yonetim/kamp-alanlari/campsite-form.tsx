"use client";

import { type AdminCampsite, AMENITIES, CITY_NAMES } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Form, Select, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function CampsiteForm({ site }: { site?: AdminCampsite }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <Form
        button={site ? "Kaydet" : "Kamp alanını ekle"}
        submit={async (data) => {
          setSaved(false);
          const body = { ...Object.fromEntries(data), amenities: data.getAll("amenities") };
          const res = site
            ? await api("PUT", `/admin/campsites/${site.id}`, body)
            : await api<{ id: string }>("POST", "/admin/campsites", body);
          if (!res.ok) return res.error;
          if (site) {
            setSaved(true);
            router.refresh();
          } else router.push(`/yonetim/kamp-alanlari/${(res.data as { id: string }).id}`);
          return null;
        }}
      >
        {(error) => (
          <>
            <Field label="Adı" name="name" defaultValue={site?.name} error={error} />
            <TextArea label="Açıklama" name="description" defaultValue={site?.description} error={error} />
            <div className="row">
              <Select
                label="İl"
                name="city"
                empty="Seçin"
                options={CITY_NAMES.map((c) => [c, c] as const)}
                defaultValue={site?.city}
                error={error}
              />
              <Field label="İlçe" name="district" defaultValue={site?.district} error={error} />
            </div>
            <div className="row">
              <Field label="Enlem" name="latitude" inputMode="decimal" defaultValue={site?.latitude} error={error} />
              <Field label="Boylam" name="longitude" inputMode="decimal" defaultValue={site?.longitude} error={error} />
            </div>
            <fieldset className="filters">
              <legend>İmkânlar</legend>
              <div>
                {Object.entries(AMENITIES).map(([key, label]) => (
                  <label key={key} className="check">
                    <input type="checkbox" name="amenities" value={key} defaultChecked={site?.amenities.some((a) => a === key)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="İndirim (%)" name="discountPercent" inputMode="numeric" defaultValue={site?.discountPercent} error={error} />
            <Field label="Telefon" name="phone" type="tel" defaultValue={site?.phone ?? ""} error={error} />
            <Field
              label="Anlaşma bitiş tarihi"
              name="agreementEndsOn"
              type="date"
              defaultValue={site?.agreementEndsOn ?? ""}
              hint="Boşsa süresizdir. Bu tarihten sonra kamp alanı listeden kalkar."
              error={error}
            />
          </>
        )}
      </Form>
        {saved && (
          <p className="notice" role="status">
            Kaydedildi.
          </p>
        )}
      </>
    );
  }

  export function OperatorForm({ site }: { site: AdminCampsite }) {
    const router = useRouter();
    return (
      <Form
        button="İşletme hesabını kaydet"
        submit={async (data) => {
          const res = await api("POST", `/admin/campsites/${site.id}/operator`, { email: data.get("email") });
          if (!res.ok) return res.error;
          router.refresh();
          return null;
        }}
      >
        {(error) => (
          <Field
            label="İşletmenin üyelik e-postası"
            name="email"
            type="email"
            defaultValue={site.operatorEmail ?? ""}
            hint="Bu üye doğrulama ekranını kullanır. Boş bırakırsanız görev kaldırılır."
            error={error}
          />
        )}
      </Form>
    );
  }
