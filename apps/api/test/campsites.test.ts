import { eq, schema as s } from "@karavan/db";
import { type CampCard, type CampCheck, type CampDesk, normalizeVehicleCode } from "@karavan/shared";
import { describe, expect, it } from "vitest";
import { campToken, readCampToken } from "../src/lib/crypto";
import { client, conn, ctx, day, jpeg, member, published } from "./helpers";

const site = (over = {}) => ({
  name: "Urla Sahil Kamp",
  description: "Deniz kıyısında karavan parseli.",
  city: "İzmir",
  district: "Urla",
  latitude: "38,32",
  longitude: "26.76",
  amenities: ["electricity", "dump"],
  discountPercent: "15",
  phone: "",
  agreementEndsOn: "",
  ...over,
});

async function campsite(over = {}) {
  const admin = await member("admin");
  const operator = await member();
  const res = await admin.call("POST", "/admin/campsites", site(over));
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  const email = (await conn.db.select().from(s.users).where(eq(s.users.id, operator.id)))[0]!.email;
  await admin.call("POST", `/admin/campsites/${id}/operator`, { email: email.toUpperCase() });
  await admin.call("POST", `/admin/campsites/${id}/status`, { status: "active" });
  return { admin, operator, id };
}

/** Teslim akışı bookings.test.ts'te sınanır; indirim yalnızca durum ve tarihe bakar. */
async function rental(status: "active" | "confirmed" = "active") {
  const ad = await published();
  const renter = await member();
  const res = await renter.call("POST", "/bookings", {
    listingId: ad.id,
    from: day(0),
    to: day(3),
    guests: 2,
    acceptLicense: true,
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  await conn.db.update(s.bookings).set({ status }).where(eq(s.bookings.id, id));
  return { ...ad, renter, bookingId: id };
}

describe("kamp alanı yönetimi", () => {
  it("yalnızca yönetici ekler; taslak ve süresi biten görünmez", async () => {
    expect((await (await member()).call("POST", "/admin/campsites", site())).statusCode).toBe(403);
    const { admin, id } = await campsite();
    const bad = await admin.call("POST", "/admin/campsites", site({ latitude: "", discountPercent: 0 }));
    expect(Object.keys(bad.json().error.fields)).toEqual(expect.arrayContaining(["latitude", "discountPercent"]));
    const found = (await client().call("GET", `/campsites/${id}`)).json();
    expect(found).toMatchObject({ latitude: 38.32, longitude: 26.76, discountPercent: 15, phone: null });
    await admin.call("PUT", `/admin/campsites/${id}`, site({ agreementEndsOn: day(-1) }));
    expect((await client().call("GET", `/campsites/${id}`)).statusCode).toBe(404);
    await admin.call("PUT", `/admin/campsites/${id}`, site({ agreementEndsOn: day(0) }));
    await admin.call("POST", `/admin/campsites/${id}/status`, { status: "ended" });
    expect((await client().call("GET", "/campsites")).json().map((c: { id: string }) => c.id)).not.toContain(id);
  });

  it("fotoğraf eklenir ve silinir; işletme görevi rolü değiştirir", async () => {
    const { admin, operator, id } = await campsite();
    expect((await admin.upload(`/admin/campsites/${id}/photos`, jpeg)).statusCode).toBe(201);
    const [photo] = (await client().call("GET", `/campsites/${id}`)).json().photos;
    expect((await client().call("GET", photo.url.replace("/api/v1", ""))).headers["content-type"]).toBe("image/webp");
    expect((await admin.call("DELETE", `/admin/campsites/${id}/photos/${photo.name}`)).statusCode).toBe(204);

    const role = async () => (await conn.db.select().from(s.users).where(eq(s.users.id, operator.id)))[0]!.role;
    expect(await role()).toBe("campsite");
    await admin.call("POST", `/admin/campsites/${id}/operator`, { email: "" });
    expect(await role()).toBe("member");
  });
});

describe("indirim kartı", () => {
  it("yalnızca süren kiralamada kart verilir", async () => {
    const waiting = await rental("confirmed");
    expect((await waiting.renter.call("GET", "/me/camp-card")).json()).toEqual([]);
    const r = await rental();
    const [card] = (await r.renter.call("GET", "/me/camp-card")).json() as CampCard[];
    expect(card).toMatchObject({ vehicleCode: r.vehicle.code, from: day(0), to: day(3) });
    expect(card!.qr).toMatch(/^data:image\/png;base64,/);
  });

  it("işletme araç numarası veya QR ile doğrular; günde bir kez kaydeder", async () => {
    const r = await rental();
    const { operator, id } = await campsite();
    const check = (who: typeof operator, code: string) => who.call("POST", "/camp/check", { campsiteId: id, code });

    expect((await check(await member(), r.vehicle.code)).statusCode).toBe(404);
    expect((await check(operator, "KRV-999999")).json().error.code).toBe("no_rental");
    const byCode = (await check(operator, r.vehicle.code.toLowerCase().replace("-", " "))).json() as CampCheck;
    expect(byCode).toMatchObject({ vehicleCode: r.vehicle.code, renter: "Ali D.", discountPercent: 15, usedToday: false });

    const qr = campToken(ctx.config.APP_SECRET, "card", r.bookingId, Date.now() + 60_000);
    const byQr = (await check(operator, qr)).json() as CampCheck;
    const old = campToken(ctx.config.APP_SECRET, "card", r.bookingId, Date.now() - 1);
    expect((await check(operator, old)).json().error.code).toBe("bad_code");
    // QR jetonu onay adımında geçmez.
    expect((await operator.call("POST", "/camp/uses", { campsiteId: id, code: qr })).statusCode).toBe(400);

    expect((await operator.call("POST", "/camp/uses", { campsiteId: id, code: byQr.token })).statusCode).toBe(201);
    const again = await operator.call("POST", "/camp/uses", { campsiteId: id, code: byCode.token });
    expect(again.json().error.code).toBe("already_used");
    expect(((await check(operator, r.vehicle.code)).json() as CampCheck).usedToday).toBe(true);
    const [desk] = (await operator.call("GET", "/camp/desks")).json() as CampDesk[];
    expect(desk).toMatchObject({ open: true, uses: [{ vehicleCode: r.vehicle.code, discountPercent: 15 }] });
  });

  it("jeton değiştirilemez, araç numarası düzeltilir", () => {
    const token = campToken("gizli-anahtar-1234567890", "card", "abc", 2000);
    expect(readCampToken("gizli-anahtar-1234567890", "card", token, 1000)).toBe("abc");
    expect(readCampToken("gizli-anahtar-1234567890", "card", token.replace("abc", "abd"), 1000)).toBeNull();
    expect(normalizeVehicleCode(" krv42 ")).toBe("KRV-0042");
    expect(normalizeVehicleCode("abc")).toBeNull();
  });
});
