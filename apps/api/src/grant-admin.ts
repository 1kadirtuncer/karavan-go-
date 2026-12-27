import { createDb, eq, schema as s } from "@karavan/db";

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.DATABASE_URL;
if (!email || !url) {
  console.error("Kullanım: pnpm admin:grant uye@ornek.com (önce siteden üye olun)");
  process.exit(1);
}
const { db, pool } = createDb(url);
const rows = await db.update(s.users).set({ role: "admin" }).where(eq(s.users.email, email)).returning();
console.log(rows.length ? `${email} artık yönetici.` : `${email} adresiyle bir üye yok.`);
await pool.end();
process.exitCode = rows.length ? 0 : 1;
