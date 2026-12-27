import { runMigrations } from "./migrations";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL tanımlı değil. .env.example dosyasını .env olarak kopyalayın.");
await runMigrations(url);
console.log("Veritabanı güncel.");
