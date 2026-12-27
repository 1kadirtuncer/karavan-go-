import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb, eq, schema as s } from "@karavan/db";
import { createTestDatabase } from "@karavan/db/testing";
import { addDays, today } from "@karavan/shared";
import sharp from "sharp";
import { afterAll, beforeAll, expect } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { testProvider } from "../src/integrations/payments/test";
import { diskStorage } from "../src/integrations/storage";

let test: Awaited<ReturnType<typeof createTestDatabase>>;
export let conn: ReturnType<typeof createDb>;
export let ctx: Parameters<typeof buildApp>[0];
export const provider = testProvider("http://localhost:3000");
export let app: Awaited<ReturnType<typeof buildApp>>;
let dir: string;
export let jpeg: Buffer;
let n = 0;
export const sms: string[] = [];
export const emails: { to: string; subject: string; text: string }[] = [];
export const day = (offset: number) => addDays(today(), offset);
export const IBAN = "TR330006100519786457841326";
export const PAYOUT = { iban: IBAN, identityNumber: "10000000146", address: "Deneme Mahallesi 1. Sokak No 1 Urla" };

beforeAll(async () => {
  test = await createTestDatabase();
  conn = createDb(test.url);
  dir = await mkdtemp(join(tmpdir(), "karavan-"));
  jpeg = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#468" } })
    .withExif({ IFD0: { ImageDescription: "gizli-konum" } })
    .jpeg()
    .toBuffer();
  ctx = {
    config: loadConfig({ NODE_ENV: "test", DATABASE_URL: test.url }),
    db: conn.db,
    messenger: { sms: async (_to, text) => void sms.push(text), email: async (to, subject, text) => void emails.push({ to, subject, text }) },
    limit: () => {},
    storage: diskStorage(dir),
    payments: provider,
    assistant: null,
  };
  app = await buildApp(ctx);
});
afterAll(async () => {
  await app.close();
  await conn.pool.end();
  await test.drop();
  await rm(dir, { recursive: true, force: true });
});

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export function client(cookie = "") {
  const call = (method: Method, url: string, payload?: object) =>
    app.inject({ method, url: `/api/v1${url}`, payload, headers: cookie ? { cookie } : {} });
  const upload = (url: string, data: Buffer, fields: Record<string, string> = {}) => {
    const boundary = "----test";
    const parts = Object.entries(fields).map(
      ([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
    );
    const head = `${parts.join("")}--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`;
    return app.inject({
      method: "POST",
      url: `/api/v1${url}`,
      payload: Buffer.concat([Buffer.from(head), data, Buffer.from(`\r\n--${boundary}--\r\n`)]),
      headers: { cookie, "content-type": `multipart/form-data; boundary=${boundary}` },
    });
  };
  return { call, upload };
}

export async function member(role: "member" | "admin" = "member") {
  n++;
  const res = await client().call("POST", "/auth/register", {
    firstName: "Ali",
    lastName: "Demir",
    email: `m${n}@ornek.com`,
    phone: `0532${String(n).padStart(7, "0")}`,
    password: "uzun-bir-parola",
    acceptTerms: true,
    acknowledgePrivacy: true,
  });
  const c = res.cookies[0]!;
  const me = client(`${c.name}=${c.value}`);
  await me.call("POST", "/auth/phone/verify", { code: sms.at(-1)!.match(/\d{6}/)![0] });
  if (role === "admin") await conn.db.update(s.users).set({ role }).where(eq(s.users.id, res.json().id));
  return { ...me, id: res.json().id as string, cookie: `${c.name}=${c.value}` };
}

export const vehicle = (over = {}) => ({
  plate: `35 AB ${100 + ++n}`,
  type: "alcove",
  brand: "Fiat",
  model: "Ducato",
  modelYear: "2021",
  bodyCode: "SA",
  maxMassKg: "3500",
  ...over,
});
export const listing = (over = {}) => ({
  title: "Aile için alkoven karavan",
  description: "Dört kişilik, bakımlı, güneş panelli alkoven karavan.",
  dailyPrice: "4000",
  depositInfo: "",
  minDays: "2",
  rules: "",
  city: "İzmir",
  district: "Urla",
  beds: "4",
  seats: "4",
  solarW: "200",
  hasShower: true,
  ...over,
});

export async function approvedVehicle(owner: Awaited<ReturnType<typeof member>>, over = {}) {
  const admin = await member("admin");
  const v = (await owner.call("POST", "/vehicles", vehicle(over))).json();
  const identity = (await owner.upload("/me/documents", jpeg, { kind: "identity" })).json();
  const reg = (await owner.upload(`/vehicles/${v.id}/documents`, jpeg, { kind: "registration" })).json();
  expect((await owner.call("POST", `/vehicles/${v.id}/submit`)).statusCode).toBe(200);
  for (const doc of [identity, reg]) await admin.call("POST", `/admin/documents/${doc.id}/decision`, { approve: true });
  const res = await admin.call("POST", `/admin/vehicles/${v.id}/approve`);
  expect(res.statusCode).toBe(200);
  return { id: v.id as string, code: res.json().code as string, admin };
}

export async function published(over = {}, vehicleOver = {}) {
  const owner = await member();
  const v = await approvedVehicle(owner, vehicleOver);
  await owner.call("PUT", "/me/payout-account", PAYOUT);
  const l = (await owner.call("POST", "/listings", { vehicleId: v.id, ...listing(over) })).json();
  await owner.upload(`/listings/${l.id}/photos`, jpeg);
  expect((await owner.call("POST", `/listings/${l.id}/publish`)).statusCode).toBe(204);
  return { owner, vehicle: v, id: l.id as string };
}

export const ids = async (query: string) =>
  ((await client().call("GET", `/listings?${query}`)).json().items as { id: string }[]).map((i) => i.id);

