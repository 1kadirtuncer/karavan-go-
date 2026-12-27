"use client";

import { useState } from "react";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function VerifyForm() {
  const [status, setStatus] = useState("");

  async function submit(data: FormData) {
    const res = await api("POST", "/auth/phone/verify", Object.fromEntries(data));
    if (!res.ok) return res.error;
    window.location.assign("/hesabim");
    return null;
  }

  async function resend() {
    const res = await api("POST", "/auth/phone/send-code");
    setStatus(res.ok ? "Yeni kod gönderildi." : res.error.message);
  }

  return (
    <>
      <Form submit={submit} button="Doğrula">
        {(error) => <Field label="Doğrulama kodu" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={error} />}
      </Form>
      <p>
        <button type="button" className="link" onClick={resend}>
          Kodu yeniden gönder
        </button>
      </p>
      <p className="hint" role="status">
        {status}
      </p>
    </>
  );
}
