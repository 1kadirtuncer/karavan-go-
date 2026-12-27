import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index";

export * as schema from "./schema/index";
export * from "drizzle-orm";
export { runMigrations } from "./migrations";

export function createDb(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 10 });
  return { db: drizzle(pool, { schema }), pool };
}

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** PostgreSQL hata kodunu ve kısıt adını sarmalanmış hatanın içinden okur. */
export function pgError(err: unknown): { code: string; constraint?: string } | null {
  for (let e = err; e instanceof Error; e = e.cause) {
    if (e instanceof pg.DatabaseError && e.code) return { code: e.code, constraint: e.constraint };
  }
  return null;
}
