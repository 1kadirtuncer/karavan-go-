"use client";

import { useRouter } from "next/navigation";
import { Form, Select, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function DecisionForm({ bookingId, refundOnly = false }: { bookingId: string; refundOnly?: boolean }) {
  const router = useRouter();
  return (
    <Form
      button="Kararı uygula"
      submit={async (data) => {
        if (!window.confirm("Karar uygulansın mı? Para hareketi geri alınamaz.")) return null;
        const res = await api("POST", `/admin/bookings/${bookingId}/decision`, Object.fromEntries(data));
        if (!res.ok) return res.error;
        router.refresh();
        return null;
      }}
    >
      {(error) => (
        <>
          <Select
            label="Karar"
            name="favor"
            options={[
              ["renter", "Kiracıya tam iade"] as const,
              ...(refundOnly ? [] : [["owner", "Ödeme sahibine"] as const]),
            ]}
            error={error}
          />
          <TextArea label="Karar notu (iki taraf da görür)" name="note" error={error} />
        </>
      )}
    </Form>
  );
}
