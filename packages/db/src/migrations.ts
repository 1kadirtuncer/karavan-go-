import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

export async function runMigrations(connectionString: string): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
