import pg from "pg";
import { runMigrations } from "./migrations";

/** Her test dosyası için boş ve göçleri çalıştırılmış ayrı bir veritabanı açar. */
export async function createTestDatabase() {
  const base = process.env.TEST_DATABASE_URL ?? "postgres://karavan:karavan@localhost:5432/karavan";
  const name = `karavan_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = async (query: string) => {
    const client = new pg.Client({ connectionString: base });
    await client.connect();
    try {
      await client.query(query);
    } finally {
      await client.end();
    }
  };
  await admin(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  await runMigrations(url.href);
  return { url: url.href, drop: () => admin(`drop database ${name} with (force)`) };
}
