"use client";

import { formatTL, stars } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { Field, Form, Select, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function PaymentForm({ id, amount }: { id: string; amount: number }) {
  return (
    <Form
      button={`${formatTL(amount)} ödemeye geç`}
      submit={async (data) => {
        const res = await api<{ url: string }>("POST", `/bookings/${id}/payment`, Object.fromEntries(data));
        if (!res.ok) return res.error;
        window.location.assign(res.data.url);
        return null;
      }}
    >
      {(error) => (
        <>
          <p className="hint">Ödeme kuruluşu bu bilgileri zorunlu tutar; burada saklanmaz.</p>
          <Field label="T.C. kimlik numarası" name="identityNumber" inputMode="numeric" maxLength={11} error={error} />
          <Field label="Açık adres" name="address" autoComplete="street-address" error={error} />
          <Field label="Şehir" name="city" autoComplete="address-level1" error={error} />
        </>
      )}
    </Form>
  );
}

export function HandoverForm({ id, kind }: { id: string; kind: "pickup" | "return" }) {
  const router = useRouter();
  return (
    <Form
      button={kind === "pickup" ? "Teslim ettim" : "İade aldım"}
      submit={async (data) => {
        const res = await api("POST", `/bookings/${id}/${kind === "pickup" ? "handover" : "return"}`, Object.fromEntries(data));
        if (!res.ok) return res.error;
        router.refresh();
        return null;
      }}
    >
      {(error) => (
        <>
          <Field label="Kiracının söylediği kod" name="code" inputMode="numeric" maxLength={6} autoComplete="off" error={error} />
          <div className="row">
            <Field label="Kilometre" name="odometerKm" inputMode="numeric" error={error} />
            <Field label="Yakıt (%)" name="fuelPercent" inputMode="numeric" error={error} />
          </div>
        </>
      )}
    </Form>
  );
}

export function DisputeForm({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Form
      button="İtiraz aç"
      submit={async (data) => {
        const res = await api("POST", `/bookings/${id}/disputes`, { reason: data.get("reason") });
        if (!res.ok) return res.error;
        router.refresh();
        return null;
      }}
    >
      {(error) => <TextArea label="Sorunu anlatın" name="reason" error={error} />}
    </Form>
  );
}

export function ReviewForm({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Form
      button="Yorumu gönder"
      submit={async (data) => {
        const res = await api("POST", `/bookings/${id}/review`, Object.fromEntries(data));
        if (!res.ok) return res.error;
        router.refresh();
        return null;
      }}
    >
      {(error) => (
        <>
          <Select
            label="Puanınız"
            name="rating"
            empty="Seçin"
            options={[5, 4, 3, 2, 1].map((n) => [String(n), `${stars(n)} (${n})`] as const)}
            error={error}
          />
          <TextArea label="Yorumunuz" name="comment" maxLength={2000} error={error} />
        </>
      )}
    </Form>
  );
}

export function ReplyForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  return (
    <Form
      button="Yanıtla"
      submit={async (data) => {
        const res = await api("POST", `/reviews/${reviewId}/reply`, { reply: data.get("reply") });
        if (!res.ok) return res.error;
        router.refresh();
        return null;
      }}
    >
      {(error) => <TextArea label="Yanıtınız" name="reply" maxLength={1000} error={error} />}
    </Form>
  );
}
