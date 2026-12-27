import type { Db } from "@karavan/db";
import type { Config } from "./config";
import type { Messenger } from "./integrations/messenger";
import type { Limiter } from "./lib/rate-limit";

export interface Context {
  config: Config;
  db: Db;
  messenger: Messenger;
  limit: Limiter;
}
