"use client";

import { BIO_MAX } from "@karavan/shared";
import { useState } from "react";
import { Form, TextArea } from "@/components/form";
import { api } from "@/lib/api";

export function BioForm({ bio }: { bio: string }) {
  const [saved, setSaved] = useState(false);
  return (
    <Form
      button="Tanıtımı kaydet"
      submit={async (data) => {
        setSaved(false);
        const res = await api("PATCH", "/me/owner-profile", { bio: data.get("bio") });
        if (!res.ok) return res.error;
        setSaved(true);
        return null;
      }}
    >
      {(error) => (
        <>
          <TextArea label="Kendinizi kiracılara tanıtın" name="bio" defaultValue={bio} maxLength={BIO_MAX} error={error} />
          {saved && (
            <p className="notice" role="status">
              Kaydedildi.
            </p>
          )}
        </>
      )}
    </Form>
  );
}
