"use client";

import { useRouter } from "next/navigation";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function PayoutForm() {
  const router = useRouter();
  async function submit(data: FormData, form: HTMLFormElement) {
    const res = await api("PUT", "/me/payout-account", Object.fromEntries(data));
    if (!res.ok) return res.error;
    form.reset();
    router.refresh();
    return null;
  }
  return (
    <Form submit={submit} button="IBAN'ı kaydet">
      {(error) => <Field label="IBAN (kendi adınıza)" name="iban" placeholder="TR.." autoComplete="off" error={error} />}
    </Form>
  );
}
