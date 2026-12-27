"use client";

import { type OwnerVehicle, VEHICLE_TYPES } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Field, Form, Select } from "./form";

export function VehicleForm({ vehicle }: { vehicle?: OwnerVehicle }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);

  async function submit(data: FormData) {
    setSaved(false);
    const body = Object.fromEntries(data);
    const res = vehicle
      ? await api<OwnerVehicle>("PATCH", `/vehicles/${vehicle.id}`, body)
      : await api<OwnerVehicle>("POST", "/vehicles", body);
    if (!res.ok) return res.error;
    if (!vehicle) router.push(`/karavanlarim/${res.data.id}`);
    else router.refresh();
    setSaved(true);
    return null;
  }

  return (
    <Form submit={submit} button={vehicle ? "Ruhsat bilgilerini kaydet" : "Karavanı kaydet"}>
      {(error) => (
        <>
          <Select
            label="Karavan tipi"
            name="type"
            empty="Seçin"
            options={Object.entries(VEHICLE_TYPES)}
            defaultValue={vehicle?.type}
            error={error}
          />
          <div className="row">
            <Field label="Plaka" name="plate" placeholder="34 ABC 123" defaultValue={vehicle?.plate} error={error} />
            <Field label="Model yılı" name="modelYear" inputMode="numeric" defaultValue={vehicle?.modelYear} error={error} />
          </div>
          <div className="row">
            <Field label="Marka" name="brand" defaultValue={vehicle?.brand} error={error} />
            <Field label="Model" name="model" defaultValue={vehicle?.model} error={error} />
          </div>
          <div className="row">
            <Field
              label="Azami yüklü ağırlık (kg)"
              name="maxMassKg"
              inputMode="numeric"
              defaultValue={vehicle?.maxMassKg}
              error={error}
            />
            <Field label="Ruhsat gövde kodu" name="bodyCode" defaultValue={vehicle?.bodyCode ?? ""} error={error} />
          </div>
          <p className="hint">
            İki bilgi de ruhsatta yazar. Motorlu karavanın yayınlanabilmesi için gövde kodu SA olmalıdır; çekme karavanda
            boş bırakabilirsiniz.
          </p>
          {saved && (
            <p className="success" role="status">
              Kaydedildi.
            </p>
          )}
        </>
      )}
    </Form>
  );
}
