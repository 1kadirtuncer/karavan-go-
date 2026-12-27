"use client";

import { today } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function PeriodForm({ path, button, price }: { path: string; button: string; price?: boolean }) {
  const router = useRouter();
  async function submit(data: FormData, form: HTMLFormElement) {
    const res = await api("POST", path, Object.fromEntries(data));
    if (!res.ok) return res.error;
    form.reset();
    router.refresh();
    return null;
  }
  return (
    <Form submit={submit} button={button}>
      {(error) => (
        <>
          <div className="row">
            <Field label="Başlangıç" name="from" type="date" min={today()} error={error} />
            <Field label="Bitiş" name="to" type="date" min={today()} hint="Bu gün dahil değildir." error={error} />
          </div>
          {price && <Field label="Günlük ücret (TL)" name="dailyPrice" inputMode="numeric" error={error} />}
        </>
      )}
    </Form>
  );
}
