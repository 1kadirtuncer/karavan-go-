import { z } from "zod";
import { normalizePhone } from "./phone";

const name = (label: string) =>
  z
    .string({ error: `${label} yazın.` })
    .trim()
    .min(2, `${label} en az 2 harf olmalı.`)
    .max(60, `${label} en fazla 60 harf olabilir.`);

const email = z
  .string({ error: "E-posta adresinizi yazın." })
  .trim()
  .max(254, "E-posta adresi çok uzun.")
  .pipe(z.email("Geçerli bir e-posta adresi yazın. Örnek: ad@ornek.com"))
  .transform((v) => v.toLowerCase());

const phone = z
  .string({ error: "Cep telefonunuzu yazın." })
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Cep telefonunu 05XX XXX XX XX biçiminde yazın.",
      });
      return z.NEVER;
    }
    return normalized;
  });

export const PASSWORD_MIN = 10;

const password = z
  .string({ error: "Parola yazın." })
  .min(PASSWORD_MIN, `Parola en az ${PASSWORD_MIN} karakter olmalı.`)
  .max(128, "Parola en fazla 128 karakter olabilir.");

const accepted = (message: string) => z.literal(true, { error: message });

export const registerSchema = z.object({
  firstName: name("Ad"),
  lastName: name("Soyad"),
  email,
  phone,
  password,
  acceptTerms: accepted("Devam etmek için üyelik sözleşmesini kabul edin."),
  acknowledgePrivacy: accepted("Devam etmek için aydınlatma metnini okuduğunuzu belirtin."),
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: "Parolanızı yazın." }).min(1, "Parolanızı yazın.").max(128, "Parola çok uzun."),
});

export const verifyPhoneSchema = z.object({
  code: z
    .string({ error: "Kodu yazın." })
    .trim()
    .regex(/^\d{6}$/, "SMS ile gelen 6 haneli kodu yazın."),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string().min(20, "Bağlantı geçersiz.").max(200, "Bağlantı geçersiz."),
  password,
});

export const updateMeSchema = z
  .object({ firstName: name("Ad"), lastName: name("Soyad"), phone })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Değiştirilecek bir bilgi yazın.");

export type RegisterInput = z.input<typeof registerSchema>;
export type LoginInput = z.input<typeof loginSchema>;

/** API'nin oturumdaki üye için döndürdüğü bilgi. */
export interface Me {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  phoneVerified: boolean;
  role: "member" | "campsite" | "admin";
}

/** Bütün hata yanıtlarının biçimi. */
export interface ApiError {
  error: { code: string; message: string; fields?: Record<string, string>; retryAfter?: number };
}

/** Metin değişince sürüm artırılır; üyenin hangi metni onayladığı saklanır. */
export const CONSENT_VERSIONS = { terms: "taslak-1", privacyNotice: "taslak-1" } as const;
