import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, eq, pgError, schema as s, sql } from "../src/index";
import { createTestDatabase } from "../src/testing";

let test: Awaited<ReturnType<typeof createTestDatabase>>;
let conn: ReturnType<typeof createDb>;
let n = 0;

beforeAll(async () => {
  test = await createTestDatabase();
  conn = createDb(test.url);
});
afterAll(async () => {
  await conn.pool.end();
  await test.drop();
});

const one = <T>(rows: T[]): T => rows[0]!;

async function violates(p: PromiseLike<unknown>, constraint: string) {
  const err = await Promise.resolve(p).then(() => null, (e: unknown) => e);
  expect(pgError(err)?.constraint).toBe(constraint);
}

async function user() {
  n++;
  return one(
    await conn.db
      .insert(s.users)
      .values({
        firstName: "Test",
        lastName: "Üye",
        email: `u${n}@ornek.com`,
        phone: `+905${String(n).padStart(9, "0")}`,
        passwordHash: "x",
      })
      .returning(),
  );
}

async function vehicle(ownerId: string, values: Partial<typeof s.vehicles.$inferInsert> = {}) {
  return one(
    await conn.db
      .insert(s.vehicles)
      .values({
        ownerId,
        plate: `34 T ${++n}`,
        type: "alcove",
        brand: "Fiat",
        model: "Ducato",
        modelYear: 2021,
        bodyCode: "SA",
        maxMassKg: 3500,
        ...values,
      })
      .returning(),
  );
}

const listingValues = (vehicleId: string) => ({
  vehicleId,
  title: "Deneme",
  dailyPrice: 500_000,
  city: "İzmir",
  district: "Urla",
  location: { x: 26.76, y: 38.32 },
});

/** Yayında bir ilan, sahibi ve bir kiracı */
async function market() {
  const owner = await user();
  const renter = await user();
  await conn.db.insert(s.ownerProfiles).values({ userId: owner.id });
  await conn.db.insert(s.payoutAccounts).values({
    ownerId: owner.id,
    subMerchantType: "personal",
    ibanEncrypted: "x",
    ibanLast4: "0000",
    active: true,
  });
  const v = await vehicle(owner.id, { status: "approved" });
  const listing = one(
    await conn.db.insert(s.listings).values({ ...listingValues(v.id), status: "published" }).returning(),
  );
  return { owner, renter, vehicle: v, listing };
}

async function booking(m: Awaited<ReturnType<typeof market>>, status: "confirmed" | "completed" = "confirmed") {
  return one(
    await conn.db
      .insert(s.bookings)
      .values({
        listingId: m.listing.id,
        renterId: m.renter.id,
        ownerId: m.owner.id,
        startsOn: "2027-06-01",
        endsOn: "2027-06-05",
        guests: 2,
        rentAmount: 2_000_000,
        priceBreakdown: [],
        status,
      })
      .returning(),
  );
}

const payment = (bookingId: string) => ({ bookingId, amount: 2_000_000, ownerAmount: 2_000_000, idempotencyKey: `k${++n}` });

describe("araç numarası", () => {
  it("onayda KRV-0001 biçiminde verilir ve değiştirilemez", async () => {
    const owner = await user();
    const v = await vehicle(owner.id);
    expect(v.code).toBeNull();
    const [a] = await conn.db.update(s.vehicles).set({ status: "approved" }).where(eq(s.vehicles.id, v.id)).returning();
    expect(a!.code).toMatch(/^KRV-\d{4}$/);
    expect(a!.approvedAt).toBeInstanceOf(Date);
    await violates(conn.db.update(s.vehicles).set({ code: "KRV-9999" }).where(eq(s.vehicles.id, v.id)), "vehicles_code_immutable");
    await violates(conn.db.delete(s.vehicles).where(eq(s.vehicles.id, v.id)), "vehicles_coded_kept");
    await violates(vehicle(owner.id, { code: "KRV-0042" }), "vehicles_code_generated");
  });

  it("10.000'inci araçta kesilmez", async () => {
    const owner = await user();
    await conn.db.execute(sql`select setval('vehicle_code_seq', 12344)`);
    expect((await vehicle(owner.id, { status: "approved" })).code).toBe("KRV-12345");
  });

  it("ruhsatında SA kodu olmayan motorlu araç onaylanamaz, çekme karavan onaylanır", async () => {
    const owner = await user();
    await violates(vehicle(owner.id, { status: "approved", bodyCode: "BB" }), "vehicles_motor_needs_sa");
    await violates(vehicle(owner.id, { status: "approved", bodyCode: null }), "vehicles_motor_needs_sa");
    expect((await vehicle(owner.id, { status: "approved", type: "towed", bodyCode: null })).code).toBeTruthy();
  });
});

describe("ilan ve takvim", () => {
  it("onaysız araçla veya ödeme hesabı olmadan yayınlanamaz", async () => {
    const owner = await user();
    const v = await vehicle(owner.id, { status: "approved" });
    await violates(conn.db.insert(s.listings).values({ ...listingValues(v.id), status: "published" }), "listings_publish_ready");
  });

  it("konum kaydedilir ve uzaklık hesaplanır", async () => {
    const { listing } = await market();
    expect(listing.location).toEqual({ x: 26.76, y: 38.32 });
    const res = await conn.db.execute<{ km: number }>(sql`
      select st_distance(location::geography, st_setsrid(st_point(27.14, 38.42), 4326)::geography) / 1000 as km
      from listings where id = ${listing.id}`);
    expect(res.rows[0]!.km).toBeGreaterThan(30);
    expect(res.rows[0]!.km).toBeLessThan(40);
  });

  it("aynı gün iki kez verilemez, bitiş günü yeni kiralama başlayabilir", async () => {
    const { listing } = await market();
    const add = (period: string) =>
      conn.db.insert(s.calendarBlocks).values({ listingId: listing.id, kind: "owner", period });
    await add("[2027-06-01,2027-06-08)");
    await violates(add("[2027-06-07,2027-06-10)"), "calendar_no_overlap");
    await add("[2027-06-08,2027-06-10)");
  });

  it("aynı anda gelen iki istekten yalnızca biri tarihi alır", async () => {
    const { listing } = await market();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        conn.db.insert(s.calendarBlocks).values({ listingId: listing.id, kind: "owner", period: "[2027-07-01,2027-07-05)" }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});

describe("ödeme", () => {
  let m: Awaited<ReturnType<typeof market>>;
  let b: Awaited<ReturnType<typeof booking>>;
  beforeEach(async () => {
    m = await market();
    b = await booking(m);
  });

  it("sahibin payından kesinti yapılamaz", () =>
    violates(conn.db.insert(s.payments).values({ ...payment(b.id), ownerAmount: 1_900_000 }), "payments_zero_commission"));

  it("teslimden önce veya açık itiraz varken onaylanamaz", async () => {
    const p = one(await conn.db.insert(s.payments).values({ ...payment(b.id), status: "held" }).returning());
    const approve = () => conn.db.update(s.payments).set({ status: "approved" }).where(eq(s.payments.id, p.id));
    await violates(approve(), "payments_need_pickup");
    await conn.db.insert(s.handovers).values({ bookingId: b.id, kind: "pickup", codeHash: "x", confirmedAt: new Date() });
    await conn.db.insert(s.disputes).values({ bookingId: b.id, openedBy: m.renter.id, reason: "Arıza" });
    await violates(approve(), "payments_no_open_dispute");
    await conn.db.update(s.disputes).set({ status: "owner_favored" }).where(eq(s.disputes.bookingId, b.id));
    await approve();
  });

  it("iade toplamı ödemeyi aşamaz", async () => {
    const p = one(await conn.db.insert(s.payments).values(payment(b.id)).returning());
    const refund = (amount: number) =>
      conn.db.insert(s.refunds).values({ paymentId: p.id, amount, reason: "iptal", idempotencyKey: `r${++n}` });
    await refund(1_500_000);
    await violates(refund(500_001), "refunds_within_payment");
    await refund(500_000);
  });

  it("ödeme geçmişi değiştirilemez, kiralama başına tek canlı ödeme olur", async () => {
    const p = one(await conn.db.insert(s.payments).values(payment(b.id)).returning());
    await conn.db.insert(s.paymentEvents).values({ paymentId: p.id, toStatus: "pending", source: "test" });
    await violates(conn.db.delete(s.paymentEvents).where(eq(s.paymentEvents.paymentId, p.id)), "payment_events_append_only");
    await violates(conn.db.insert(s.payments).values(payment(b.id)), "payments_one_live");
  });
});

describe("yorum", () => {
  const review = (m: Awaited<ReturnType<typeof market>>, bookingId: string, rating: number, renterId = m.renter.id) =>
    conn.db.insert(s.reviews).values({ bookingId, listingId: m.listing.id, ownerId: m.owner.id, renterId, rating });

  it("yalnızca tamamlanan kiralamanın kiracısı bir kez yazabilir", async () => {
    const m = await market();
    await violates(review(m, (await booking(m)).id, 5), "reviews_need_completed_booking");
    const done = await booking(m, "completed");
    await violates(review(m, done.id, 5, (await user()).id), "reviews_need_completed_booking");
    await violates(review(m, done.id, 6), "reviews_rating");
    await review(m, done.id, 5);
    await violates(review(m, done.id, 1), "reviews_booking_id_unique");
  });

  it("aynı anda gelen puanlar ilanın ve sahibin ortalamasına yansır", async () => {
    for (let round = 0; round < 5; round++) {
      const m = await market();
      const bs = await Promise.all([5, 4, 4].map(async (r) => ({ r, id: (await booking(m, "completed")).id })));
      await Promise.all(bs.map(({ id, r }) => review(m, id, r)));
      const [l] = await conn.db.select().from(s.listings).where(eq(s.listings.id, m.listing.id));
      const [o] = await conn.db.select().from(s.ownerProfiles).where(eq(s.ownerProfiles.userId, m.owner.id));
      expect([l!.ratingAverage, l!.ratingCount]).toEqual(["4.33", 3]);
      expect([o!.ratingAverage, o!.ratingCount]).toEqual(["4.33", 3]);
    }
  });
});
