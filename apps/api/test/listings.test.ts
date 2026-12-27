import { eq, schema as s } from "@karavan/db";
import { describe, expect, it } from "vitest";
import { decrypt } from "../src/lib/crypto";
import { approvedVehicle, client, conn, day, IBAN, ids, jpeg, listing, member, PAYOUT, published, vehicle } from "./helpers";
import sharp from "sharp";
import { app } from "./helpers";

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
    expect((await owner.call("PUT", "/me/payout-account", { ...PAYOUT, iban: "TR00" })).statusCode).toBe(400);
    const res = await owner.call("PUT", "/me/payout-account", PAYOUT);
    expect(res.json()).toEqual({ account: { ibanLast4: "1326", active: true }, test: true });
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
