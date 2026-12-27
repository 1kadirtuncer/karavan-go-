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
    MESSAGE_DRIVER: z.enum(["console"]).default("console"),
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
    if (env.NODE_ENV !== "production") return;
    if (env.APP_SECRET === DEV_SECRET || env.APP_SECRET.length < 32) {
      ctx.addIssue({ code: "custom", path: ["APP_SECRET"], message: "Canlıda en az 32 karakterlik gizli anahtar gerekir." });
    }
    if (env.MESSAGE_DRIVER === "console") {
      ctx.addIssue({
        code: "custom",
        path: ["MESSAGE_DRIVER"],
        message: "Canlıda SMS ve e-posta sağlayıcısı gerekir; henüz bağlanmadı.",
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
