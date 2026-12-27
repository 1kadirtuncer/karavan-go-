import type { Db } from "@karavan/db";
import type { Config } from "./config";
import type { Messenger } from "./integrations/messenger";
import type { PaymentProvider } from "./integrations/payments/types";
import type { Storage } from "./integrations/storage";
import type { Limiter } from "./lib/rate-limit";

export interface Context {
  config: Config;
  db: Db;
  messenger: Messenger;
  limit: Limiter;
  storage: Storage;
  payments: PaymentProvider;
}
