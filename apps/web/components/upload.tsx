"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Form, Select } from "./form";

export function Upload({
  path,
  label,
  accept,
  kinds,
}: {
  path: string;
  label: string;
  accept: string;
  kinds?: (readonly [string, string])[];
}) {
  const router = useRouter();
  async function submit(data: FormData, form: HTMLFormElement) {
    const file = data.get("file") as File | null;
    if (!file?.size) return { code: "no_file", message: "Bir dosya seçin." };
    if (file.size > 10 * 1024 * 1024) return { code: "file_too_large", message: "Dosya en fazla 10 MB olabilir." };
    // Tür alanı dosyadan önce gönderilmeli.
    const body = new FormData();
    if (kinds) body.set("kind", data.get("kind") as string);
    body.set("file", file);
    const res = await api("POST", path, body);
    if (!res.ok) return res.error;
    form.reset();
    router.refresh();
    return null;
  }
  return (
    <Form submit={submit} button="Yükle">
      {(error) => (
        <>
          {kinds && <Select label="Belge türü" name="kind" options={kinds} error={error} />}
          <div className="field">
            <label>
              {label}
              <input type="file" name="file" accept={accept} />
            </label>
          </div>
        </>
      )}
    </Form>
  );
}
