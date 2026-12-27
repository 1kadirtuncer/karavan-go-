"use client";

import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function LoginForm({ next }: { next: string }) {
  async function submit(data: FormData) {
    const res = await api("POST", "/auth/login", Object.fromEntries(data));
    if (!res.ok) return res.error;
    window.location.assign(next);
    return null;
  }

  return (
    <Form submit={submit} button="Giriş yap">
      {(error) => (
        <>
          <Field label="E-posta" name="email" type="email" autoComplete="email" error={error} />
          <Field label="Parola" name="password" type="password" autoComplete="current-password" error={error} />
        </>
      )}
    </Form>
  );
}
