"use client";

import { MESSAGE_MAX } from "@karavan/shared";
import { useRouter } from "next/navigation";
import { Form, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function ContactForm({ listingId }: { listingId: string }) {
  const router = useRouter();
  return (
    <Form
      button="Mesaj gönder"
      submit={async (data) => {
        const res = await api<{ id: string }>("POST", `/listings/${listingId}/conversations`, { body: data.get("body") });
        if (!res.ok) return res.error;
        router.push(`/mesajlar/${res.data.id}`);
        return null;
      }}
    >
      {(error) => <TextArea label="Sahibine yazın" name="body" maxLength={MESSAGE_MAX} error={error} />}
    </Form>
  );
}
