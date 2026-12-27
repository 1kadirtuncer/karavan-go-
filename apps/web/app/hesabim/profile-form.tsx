"use client";

import { formatPhone, type Me } from "@karavan/shared";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function ProfileForm({ me }: { me: Me }) {
  async function submit(data: FormData) {
    const res = await api<Me>("PATCH", "/me", Object.fromEntries(data));
    if (!res.ok) return res.error;
    window.location.assign(res.data.phoneVerified ? "/hesabim" : "/telefon-dogrula");
    return null;
  }

  return (
    <Form submit={submit} button="Kaydet">
      {(error) => (
        <>
          <Field label="Ad" name="firstName" defaultValue={me.firstName} error={error} />
          <Field label="Soyad" name="lastName" defaultValue={me.lastName} error={error} />
          <Field label="Cep telefonu" name="phone" type="tel" defaultValue={formatPhone(me.phone)} error={error} />
        </>
      )}
    </Form>
  );
}
