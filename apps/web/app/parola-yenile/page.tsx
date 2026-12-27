"use client";

import { PASSWORD_MIN } from "@karavan/shared";
import Link from "next/link";
import { useState } from "react";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export default function Page() {
  const [done, setDone] = useState(false);

  async function submit(data: FormData) {
    const token = window.location.hash.slice(1);
    const res = await api("POST", "/auth/password/reset", { token, password: data.get("password") });
    if (!res.ok) return res.error;
    setDone(true);
    return null;
  }

  return (
    <div className="narrow">
      <h1>Yeni parola</h1>
      {done ? (
        <p className="success" role="status">
          Parolanız değişti. <Link href="/giris">Yeni parolanızla giriş yapın</Link>.
        </p>
      ) : (
        <Form submit={submit} button="Parolayı değiştir">
          {(error) => (
            <Field
              label="Yeni parola"
              name="password"
              type="password"
              autoComplete="new-password"
              hint={`En az ${PASSWORD_MIN} karakter.`}
              error={error}
            />
          )}
        </Form>
      )}
    </div>
  );
}
