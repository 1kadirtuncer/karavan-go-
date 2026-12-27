import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb, eq, schema as s } from "@karavan/db";
import { createTestDatabase } from "@karavan/db/testing";
import { addDays, today } from "@karavan/shared";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { testPayouts } from "../src/integrations/payout";
import { diskStorage } from "../src/integrations/storage";
import { decrypt } from "../src/lib/crypto";
import { createLimiter } from "../src/lib/rate-limit";

let test: Awaited<ReturnType<typeof createTestDatabase>>;
let conn: ReturnType<typeof createDb>;
let app: Awaited<ReturnType<typeof buildApp>>;
let dir: string;
let jpeg: Buffer;
let n = 0;
const sms: string[] = [];
const day = (offset: number) => addDays(today(), offset);
const IBAN = "TR330006100519786457841326";

beforeAll(async () => {
  test = await createTestDatabase();
  conn = createDb(test.url);
  dir = await mkdtemp(join(tmpdir(), "karavan-"));
  jpeg = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#468" } })
    .withExif({ IFD0: { ImageDescription: "gizli-konum" } })
    .jpeg()
    .toBuffer();
  app = await buildApp({
    config: loadConfig({ NODE_ENV: "test", DATABASE_URL: test.url }),
    db: conn.db,
    messenger: { sms: async (_to, text) => void sms.push(text), email: async () => {} },
    limit: () => {},
    storage: diskStorage(dir),
    payouts: testPayouts,
  });
});
afterAll(async () => {
  await app.close();
  await conn.pool.end();
  await test.drop();
  await rm(dir, { recursive: true, force: true });
});

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

function client(cookie = "") {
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

async function member(role: "member" | "admin" = "member") {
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
  return { ...me, id: res.json().id as string };
}

const vehicle = (over = {}) => ({
  plate: `35 AB ${100 + ++n}`,
  type: "alcove",
  brand: "Fiat",
  model: "Ducato",
  modelYear: "2021",
  bodyCode: "SA",
  maxMassKg: "3500",
  ...over,
});
const listing = (over = {}) => ({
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

async function approvedVehicle(owner: Awaited<ReturnType<typeof member>>, over = {}) {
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

async function published(over = {}, vehicleOver = {}) {
  const owner = await member();
  const v = await approvedVehicle(owner, vehicleOver);
  await owner.call("PUT", "/me/payout-account", { iban: IBAN });
  const l = (await owner.call("POST", "/listings", { vehicleId: v.id, ...listing(over) })).json();
  await owner.upload(`/listings/${l.id}/photos`, jpeg);
  expect((await owner.call("POST", `/listings/${l.id}/publish`)).statusCode).toBe(204);
  return { owner, vehicle: v, id: l.id as string };
}

const ids = async (query: string) =>
  ((await client().call("GET", `/listings?${query}`)).json().items as { id: string }[]).map((i) => i.id);

describe("karavan onayı", () => {
  it("belgesiz gönderilemez, belgeler onaylanmadan karavan onaylanmaz, onayda numara verilir", async () => {
    const owner = await member();
    const admin = await member("admin");
    const v = (await owner.call("POST", "/vehicles", vehicle())).json();
    const submit = () => owner.call("POST", `/vehicles/${v.id}/submit`);
    expect((await submit()).json().error.code).toBe("needs_registration");
    const reg = (await owner.upload(`/vehicles/${v.id}/documents`, jpeg, { kind: "registration" })).json();
    expect((await submit()).json().error.code).toBe("needs_identity");
    const identity = (await owner.upload("/me/documents", jpeg, { kind: "identity" })).json();
    expect((await submit()).json().status).toBe("submitted");
    expect((await owner.call("PATCH", `/vehicles/${v.id}`, vehicle())).statusCode).toBe(409);

    const queue = (await admin.call("GET", "/admin/reviews-queue")).json();
    expect(queue.vehicles.map((x: { id: string }) => x.id)).toContain(v.id);
    const approve = () => admin.call("POST", `/admin/vehicles/${v.id}/approve`);
    expect((await approve()).json().error.code).toBe("needs_registration");
    await admin.call("POST", `/admin/documents/${reg.id}/decision`, { approve: true });
    expect((await approve()).json().error.code).toBe("needs_identity");
    await admin.call("POST", `/admin/documents/${identity.id}/decision`, { approve: true });
    expect((await approve()).json().code).toMatch(/^KRV-\d{4}$/);

    const sticker = await owner.call("GET", `/me/vehicles/${v.id}/sticker`);
    expect(sticker.body).toContain("KRV-");
  });

  it("ruhsatında SA olmayan motorlu karavan gönderilemez", async () => {
    const owner = await member();
    const v = (await owner.call("POST", "/vehicles", vehicle({ bodyCode: "" }))).json();
    expect((await owner.call("POST", `/vehicles/${v.id}/submit`)).json().error.code).toBe("needs_sa");
  });

  it("başkasının karavanı ve belgesi görünmez; yönetici olmayan onaylayamaz", async () => {
    const owner = await member();
    const other = await member();
    const v = (await owner.call("POST", "/vehicles", vehicle())).json();
    const doc = (await owner.upload(`/vehicles/${v.id}/documents`, jpeg, { kind: "registration" })).json();
    expect((await other.call("GET", `/me/vehicles/${v.id}`)).statusCode).toBe(404);
    expect((await other.call("PATCH", `/vehicles/${v.id}`, vehicle())).statusCode).toBe(404);
    expect((await other.call("GET", `/documents/${doc.id}/file`)).statusCode).toBe(404);
    expect((await client().call("GET", `/documents/${doc.id}/file`)).statusCode).toBe(401);
    expect((await owner.call("GET", `/documents/${doc.id}/file`)).statusCode).toBe(200);
    expect((await other.call("GET", "/admin/reviews-queue")).statusCode).toBe(403);
    expect((await other.call("POST", `/admin/vehicles/${v.id}/approve`)).statusCode).toBe(403);
  });

  it("uzantıya değil içeriğe bakar", async () => {
    const owner = await member();
    const res = await owner.upload("/me/documents", Buffer.from("<script>alert(1)</script>"), { kind: "identity" });
    expect(res.json().error.code).toBe("bad_file");
    const big = await owner.upload("/me/documents", Buffer.alloc(10 * 1024 * 1024 + 1), { kind: "identity" });
    expect(big.statusCode).toBe(413);
  });
});

describe("ilan", () => {
  it("IBAN şifreli saklanır", async () => {
    const owner = await member();
    expect((await owner.call("PUT", "/me/payout-account", { iban: "TR00" })).statusCode).toBe(400);
    const res = await owner.call("PUT", "/me/payout-account", { iban: IBAN });
    expect(res.json()).toEqual({ account: { ibanLast4: "1326", active: true } });
    const [row] = await conn.db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.ownerId, owner.id));
    expect(row!.ibanEncrypted).not.toContain("0006100519");
    expect(decrypt("yalnizca-gelistirme-icin-gizli-anahtar", row!.ibanEncrypted)).toBe(IBAN);
  });

  it("onay, IBAN ve fotoğraf olmadan yayınlanmaz; taslak başkasına kapalıdır", async () => {
    const owner = await member();
    const v = (await owner.call("POST", "/vehicles", vehicle())).json();
    const l = (await owner.call("POST", "/listings", { vehicleId: v.id, ...listing() })).json();
    const publish = () => owner.call("POST", `/listings/${l.id}/publish`);
    expect((await publish()).json().error.code).toBe("not_approved");
    expect((await client().call("GET", `/listings/${l.id}`)).statusCode).toBe(404);
    expect((await owner.call("GET", `/listings/${l.id}`)).statusCode).toBe(200);
    expect((await owner.call("POST", "/listings", { vehicleId: v.id, ...listing() })).json().error.code).toBe(
      "listing_exists",
    );
  });

  it("fotoğrafı küçültür ve konum bilgisini siler", async () => {
    const { id } = await published();
    const detail = (await client().call("GET", `/listings/${id}`)).json();
    const file = await app.inject({ method: "GET", url: detail.photos[0].url });
    expect(file.headers["content-type"]).toBe("image/webp");
    const meta = await sharp(file.rawPayload).metadata();
    expect([meta.width, meta.height, meta.exif]).toEqual([1600, 800, undefined]);
    expect(file.rawPayload.includes("gizli-konum")).toBe(false);
    expect(detail.owner.name).toBe("Ali D.");
    expect(detail).not.toHaveProperty("plate");
  });

  it("şehir, uzaklık, kişi, tip, donanım, ehliyet ve fiyata göre arar", async () => {
    const a = await published({ city: "Muğla", district: "Fethiye", dailyPrice: "3000" });
    const b = await published(
      { city: "Muğla", district: "Datça", dailyPrice: "6000", hasShower: false, solarW: "", beds: "2", seats: "2" },
      { maxMassKg: "4200" },
    );
    const only = async (q: string) => (await ids(`city=Mu%C4%9Fla&${q}`)).sort();
    const both = [a.id, b.id].sort();
    expect(await only("")).toEqual(both);
    expect(await only("guests=4")).toEqual([a.id]);
    expect(await only("feature=hasShower")).toEqual([a.id]);
    expect(await only("solar=true")).toEqual([a.id]);
    expect(await only("licenseB=true")).toEqual([a.id]);
    expect(await only("maxPrice=5000")).toEqual([a.id]);
    expect(await only("minPrice=5000")).toEqual([b.id]);
    expect(await only("type=towed")).toEqual([]);
    expect(await ids("city=Mu%C4%9Fla&sort=price")).toEqual([a.id, b.id]);
    // Aydın merkez, Muğla merkeze yaklaşık 80 km
    expect(await ids("city=Ayd%C4%B1n")).toEqual([]);
    expect(await ids("city=Ayd%C4%B1n&radiusKm=100")).toEqual(expect.arrayContaining(both));
    await a.owner.call("POST", `/listings/${a.id}/pause`);
    expect(await only("")).toEqual([b.id]);
  });

  it("kapalı tarihler aramadan düşer; sezon fiyatı toplamı değiştirir", async () => {
    const { owner, id } = await published({ city: "Van", district: "Edremit" });
    const block = (from: number, to: number) =>
      owner.call("POST", `/listings/${id}/calendar/blocks`, { from: day(from), to: day(to) });
    expect((await block(10, 15)).statusCode).toBe(201);
    expect((await block(14, 16)).json().error.code).toBe("dates_taken");
    expect((await block(-3, 1)).statusCode).toBe(400);
    expect(await ids(`city=Van&from=${day(12)}&to=${day(14)}`)).toEqual([]);
    expect(await ids(`city=Van&from=${day(15)}&to=${day(18)}`)).toEqual([id]);
    expect(await ids(`city=Van&from=${day(20)}&to=${day(21)}`)).toEqual([]); // en az 2 gün

    await owner.call("POST", `/listings/${id}/price-rules`, { from: day(21), to: day(22), dailyPrice: "5000" });
    const quote = (await client().call("GET", `/listings/${id}/quote?from=${day(20)}&to=${day(23)}`)).json();
    expect([quote.total, quote.available]).toEqual([1_300_000, true]);
    const found = (await client().call("GET", `/listings?city=Van&from=${day(20)}&to=${day(23)}`)).json();
    expect(found.items[0].total).toBe(1_300_000);

    const [entry] = (await client().call("GET", `/listings/${id}/calendar`)).json();
    expect(entry).toMatchObject({ from: day(10), to: day(15), kind: "owner" });
    await owner.call("DELETE", `/listings/${id}/calendar/blocks/${entry.id}`);
    expect(await ids(`city=Van&from=${day(12)}&to=${day(14)}`)).toEqual([id]);
  });

  it("başkasının ilanını değiştiremez; favoriler çalışır", async () => {
    const { id } = await published({ city: "Kars", district: "Sarıkamış" });
    const other = await member();
    for (const res of [
      await other.call("PATCH", `/listings/${id}`, listing()),
      await other.call("POST", `/listings/${id}/pause`),
      await other.call("POST", `/listings/${id}/calendar/blocks`, { from: day(1), to: day(2) }),
      await other.upload(`/listings/${id}/photos`, jpeg),
    ]) {
      expect(res.statusCode).toBe(404);
    }
    await other.call("PUT", `/me/favorites/${id}`);
    expect((await other.call("GET", "/me/favorites")).json().items).toHaveLength(1);
    expect((await other.call("GET", `/listings/${id}`)).json().favorite).toBe(true);
    await other.call("DELETE", `/me/favorites/${id}`);
    expect((await other.call("GET", "/me/favorites")).json().items).toHaveLength(0);
  });
});
