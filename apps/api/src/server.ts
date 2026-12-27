import { createDb } from "@karavan/db";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { claudeModel } from "./integrations/assistant";
import { consoleMessenger, liveMessenger } from "./integrations/messenger";
import { iyzicoProvider } from "./integrations/payments/iyzico";
import { testProvider } from "./integrations/payments/test";
import { diskStorage } from "./integrations/storage";
import { createLimiter } from "./lib/rate-limit";
import { runJobs } from "./modules/bookings/jobs";
import { purgeExpired } from "./modules/retention";

const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const payments =
  config.PAYMENT_DRIVER === "iyzico"
    ? iyzicoProvider({ apiKey: config.IYZICO_API_KEY!, secretKey: config.IYZICO_SECRET_KEY!, baseUrl: config.IYZICO_BASE_URL })
    : testProvider(config.WEB_URL);
const assistantKey = config.ASSISTANT_API_KEY || config.ANTHROPIC_API_KEY;
const ctx = {
  config,
  db,
  messenger:
    config.MESSAGE_DRIVER === "live"
      ? liveMessenger({
          netgsm: { userCode: config.NETGSM_USERCODE!, password: config.NETGSM_PASSWORD!, header: config.NETGSM_HEADER! },
          smtpUrl: config.SMTP_URL!,
          mailFrom: config.MAIL_FROM!,
        })
      : consoleMessenger,
  limit: createLimiter(),
  storage: diskStorage(config.STORAGE_DIR),
  payments,
  assistant: assistantKey ? claudeModel({ apiKey: assistantKey, model: config.ASSISTANT_MODEL }) : null,
};
const app = await buildApp(ctx);

// Süre aşımı, ödeme onayı, iade ve aktarım takibi. Aynı anda tek tur çalışır.
let running = false;
const jobs = setInterval(async () => {
  if (running) return;
  running = true;
  try {
    await runJobs(ctx, (err) => app.log.error({ err }, "arka plan işi başarısız"));
    await purgeExpired(ctx);
  } catch (err) {
    app.log.error({ err }, "arka plan işleri çalışamadı");
  }
  running = false;
}, 60_000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    clearInterval(jobs);
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.API_PORT, host: config.API_HOST });
