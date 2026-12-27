"use client";

import { useRouter } from "next/navigation";
import { Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function RejectForm({ path, extra }: { path: string; extra?: object }) {
  const router = useRouter();
  async function submit(data: FormData) {
    const res = await api("POST", path, { ...extra, note: data.get("note") });
    if (!res.ok) return res.error;
    router.refresh();
    return null;
  }
  return (
    <details>
      <summary>Reddet</summary>
      <Form submit={submit} button="Reddet">
        {(error) => <Field label="Ret nedeni" name="note" error={error} />}
      </Form>
    </details>
  );
}
