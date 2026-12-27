"use client";

import { useState } from "react";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export default function Page() {
  const [sent, setSent] = useState(false);

  async function submit(data: FormData) {
    const res = await api("POST", "/auth/password/forgot", Object.fromEntries(data));
    if (!res.ok) return res.error;
    setSent(true);
    return null;
  }

  return (
    <div className="narrow">
      <h1>Parolamı unuttum</h1>
      {sent ? (
        <p className="success" role="status">
          Bu e-posta ile bir üyelik varsa yenileme bağlantısı gönderildi. Bağlantı 30 dakika geçerlidir.
        </p>
      ) : (
        <>
          <p>E-posta adresinize parola yenileme bağlantısı gönderelim.</p>
          <Form submit={submit} button="Bağlantı gönder">
            {(error) => <Field label="E-posta" name="email" type="email" autoComplete="email" error={error} />}
          </Form>
        </>
      )}
    </div>
  );
}
