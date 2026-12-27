import { createDb } from "@karavan/db";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { consoleMessenger } from "./integrations/messenger";
import { testPayouts } from "./integrations/payout";
import { diskStorage } from "./integrations/storage";
import { createLimiter } from "./lib/rate-limit";

const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const app = await buildApp({ config, db, messenger: consoleMessenger, limit: createLimiter(), storage: diskStorage(config.STORAGE_DIR), payouts: testPayouts });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.API_PORT, host: config.API_HOST });
