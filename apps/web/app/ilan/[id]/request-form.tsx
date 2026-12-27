"use client";

import { useRouter } from "next/navigation";
import { Check, Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function RequestForm({ listingId, from, to, license }: { listingId: string; from: string; to: string; license: string }) {
  const router = useRouter();
  return (
    <Form
      button="Kiralama talebi gönder"
      submit={async (data) => {
        const res = await api<{ id: string }>("POST", "/bookings", {
          listingId,
          from,
          to,
          guests: data.get("guests"),
          acceptLicense: data.get("acceptLicense") === "on",
        });
        if (!res.ok) return res.error;
        router.push(`/kiralamalarim/${res.data.id}`);
        return null;
      }}
    >
      {(error) => (
        <>
          <Field label="Kişi sayısı" name="guests" type="number" min={1} max={12} defaultValue={2} error={error} />
          <Check name="acceptLicense" error={error}>
            {license} sınıfı ehliyetim var.
          </Check>
        </>
      )}
    </Form>
  );
}
