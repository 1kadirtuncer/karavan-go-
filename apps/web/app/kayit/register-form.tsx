"use client";

import { PASSWORD_MIN, registerSchema } from "@karavan/shared";
import { Check, Field, Form } from "@/components/form";
import { api } from "@/lib/api";

export function RegisterForm() {
  async function submit(data: FormData) {
    const input = {
      ...Object.fromEntries(data),
      acceptTerms: data.get("acceptTerms") === "on",
      acknowledgePrivacy: data.get("acknowledgePrivacy") === "on",
    };
    // Aynı kurallar API'de de çalışır; burada yalnızca hızlı geri bildirim için.
    const checked = registerSchema.safeParse(input);
    if (!checked.success) {
      const fields: Record<string, string> = {};
      for (const issue of checked.error.issues) fields[String(issue.path[0])] ??= issue.message;
      return { code: "invalid_input", message: "Lütfen işaretli alanları düzeltin.", fields };
    }
    const res = await api("POST", "/auth/register", input);
    if (!res.ok) return res.error;
    window.location.assign("/telefon-dogrula");
    return null;
  }

  return (
    <Form submit={submit} button="Üye ol">
      {(error) => (
        <>
          <div className="row">
            <Field label="Ad" name="firstName" autoComplete="given-name" error={error} />
            <Field label="Soyad" name="lastName" autoComplete="family-name" error={error} />
          </div>
          <Field label="E-posta" name="email" type="email" autoComplete="email" error={error} />
          <Field label="Cep telefonu" name="phone" type="tel" autoComplete="tel" placeholder="05XX XXX XX XX" error={error} />
          <Field
            label="Parola"
            name="password"
            type="password"
            autoComplete="new-password"
            hint={`En az ${PASSWORD_MIN} karakter.`}
            error={error}
          />
          <Check name="acceptTerms" error={error}>
            <a href="/uyelik-sozlesmesi" target="_blank">
              Üyelik sözleşmesini
            </a>{" "}
            kabul ediyorum.
          </Check>
          <Check name="acknowledgePrivacy" error={error}>
            <a href="/aydinlatma-metni" target="_blank">
              Kişisel verilere ilişkin aydınlatma metnini
            </a>{" "}
            okudum.
          </Check>
        </>
      )}
    </Form>
  );
}
