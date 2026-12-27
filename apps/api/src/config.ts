import { fileURLToPath } from "node:url";
import { z } from "zod";

const DEV_SECRET = "yalnizca-gelistirme-icin-gizli-anahtar";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1),
    API_PORT: z.coerce.number().int().positive().default(4000),
    API_HOST: z.string().default("127.0.0.1"),
    WEB_URL: z.url().default("http://localhost:3000"),
    APP_SECRET: z.string().min(16).default(DEV_SECRET),
    /** "live": SMS Netgsm, e-posta SMTP ile gider. */
    MESSAGE_DRIVER: z.enum(["console", "live"]).default("console"),
    NETGSM_USERCODE: z.string().optional(),
    NETGSM_PASSWORD: z.string().optional(),
    /** Netgsm'de onaylanmış gönderici adı */
    NETGSM_HEADER: z.string().optional(),
    /** smtps://kullanici:parola@sunucu:465 */
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().optional(),
    /** X-Forwarded-For başlığına güvenilen vekiller */
    TRUST_PROXY: z.string().default("loopback"),
    /** "test": para hareketi olmayan deneme sürücüsü. */
    PAYMENT_DRIVER: z.enum(["test", "iyzico"]).default("test"),
    IYZICO_API_KEY: z.string().optional(),
    IYZICO_SECRET_KEY: z.string().optional(),
    IYZICO_BASE_URL: z.url().default("https://sandbox-api.iyzipay.com"),
    /** Yapay zeka asistanının anahtarı. Boşsa ANTHROPIC_API_KEY kullanılır; ikisi de yoksa asistan kapalıdır. */
    ASSISTANT_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    ASSISTANT_MODEL: z.string().default("claude-opus-5-6"),
    /** Bütün kullanıcıların toplam günlük mesaj tavanı; maliyeti sınırlar. */
    ASSISTANT_DAILY_LIMIT: z.coerce.number().int().positive().default(1000),
    /** Fotoğraf ve belgelerin yazıldığı klasör */
    STORAGE_DIR: z.string().default(fileURLToPath(new URL("../../../.storage", import.meta.url))),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_DRIVER === "iyzico" && !(env.IYZICO_API_KEY && env.IYZICO_SECRET_KEY)) {
      ctx.addIssue({ code: "custom", path: ["IYZICO_API_KEY"], message: "iyzico için API ve gizli anahtar gerekir." });
    }
    if (env.MESSAGE_DRIVER === "live") {
      for (const key of ["NETGSM_USERCODE", "NETGSM_PASSWORD", "NETGSM_HEADER", "SMTP_URL", "MAIL_FROM"] as const) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `Canlı ileti gönderimi için ${key} gerekir.` });
      }
    }
    if (env.NODE_ENV !== "production") return;
    if (!env.WEB_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", path: ["WEB_URL"], message: "Canlıda site adresi https ile başlamalıdır." });
    }
    if (env.APP_SECRET === DEV_SECRET || env.APP_SECRET.length < 32) {
      ctx.addIssue({ code: "custom", path: ["APP_SECRET"], message: "Canlıda en az 32 karakterlik gizli anahtar gerekir." });
    }
    if (env.MESSAGE_DRIVER === "console") {
      ctx.addIssue({
        code: "custom",
        path: ["MESSAGE_DRIVER"],
        message: "Canlıda MESSAGE_DRIVER=live olmalıdır.",
      });
    }
    if (env.PAYMENT_DRIVER === "test") {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENT_DRIVER"],
        message: "Canlıda deneme ödeme sürücüsü kullanılamaz.",
      });
    }
  });

export type Config = z.infer<typeof schema>;

export const loadConfig = (env: Record<string, string | undefined> = process.env): Config => schema.parse(env);
