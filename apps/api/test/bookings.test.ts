import { createHmac } from "node:crypto";
import { eq, schema as s } from "@karavan/db";
import type { AdminPayments, BookingDetail } from "@karavan/shared";
import { cancellationRefund, estimatedPayout, isTcIdentity, today } from "@karavan/shared";
import { describe, expect, it } from "vitest";
import { iyzicoProvider } from "../src/integrations/payments/iyzico";
import { ProviderRejected } from "../src/integrations/payments/types";
import { runJobs } from "../src/modules/bookings/jobs";
import { app, client, conn, ctx, day, jpeg, member, provider, published } from "./helpers";

type Member = Awaited<ReturnType<typeof member>>;
const BUYER = { identityNumber: "10000000146", address: "Deneme Mahallesi 2. Sokak No 2", city: "Ankara" };
const NIGHT = 400_000; // kuruş

const get = async (who: Member, id: string) => (await who.call("GET", `/bookings/${id}`)).json() as BookingDetail;
const jobs = async (now?: Date) => {
  const errors: unknown[] = [];
  await runJobs(ctx, (e) => errors.push(e), now);
  return errors;
};
const later = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const payment = async (bookingId: string) =>
  (await conn.db.select().from(s.payments).where(eq(s.payments.bookingId, bookingId))).filter((p) => p.status !== "failed")[0];
const refunded = async (paymentId: string) =>
  provider.transactions.get((await conn.db.select().from(s.payments).where(eq(s.payments.id, paymentId)))[0]!.providerTransactionId!)!
    .refunded;

async function requested(from = 20, nights = 3) {
  const ad = await published();
  const renter = await member();
  const res = await renter.call("POST", "/bookings", {
    listingId: ad.id,
    from: day(from),
    to: day(from + nights),
    guests: 2,
    acceptLicense: true,
  });
  expect(res.statusCode, res.body).toBe(201);
  return { ...ad, renter, bookingId: res.json().id as string };
}

/** Ödeme formunu açar; jetonu döndürür. */
async function checkout(renter: Member, bookingId: string) {
  const res = await renter.call("POST", `/bookings/${bookingId}/payment`, BUYER);
  expect(res.statusCode, res.body).toBe(200);
  return (res.json().url as string).split("/").at(-1)!;
}

/** iyzico'nun tarayıcıdan yaptığı form gönderimi */
const callback = (token: string) =>
  app.inject({
    method: "POST",
    url: "/api/v1/payments/iyzico/callback",
    payload: `token=${token}`,
    headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://sandbox-cpp.iyzipay.com" },
  });

async function paid(from = 20, nights = 3) {
  const b = await requested(from, nights);
  expect((await b.owner.call("POST", `/bookings/${b.bookingId}/accept`)).statusCode).toBe(204);
  const token = await checkout(b.renter, b.bookingId);
  provider.pay(token);
  const res = await callback(token);
  expect(res.statusCode).toBe(303);
  expect(res.headers.location).toBe(`http://localhost:3000/kiralamalarim/${b.bookingId}`);
  return { ...b, token };
}

/** Bugün başlayan, teslimi kaydedilmiş kiralama */
async function pickedUp(nights = 3) {
  const b = await paid(0, nights);
  const code = (await get(b.renter, b.bookingId)).code!;
  expect(code.kind).toBe("pickup");
  const res = await b.owner.call("POST", `/bookings/${b.bookingId}/handover`, { code: code.value, odometerKm: "1000", fuelPercent: "" });
  expect(res.statusCode, res.body).toBe(204);
  return b;
}

describe("kiralama talebi", () => {
  it("fiyatı dondurur; kabulde tarihleri kapatır; ikinci kiracı aynı tarihleri alamaz", async () => {
    const b = await requested();
    const second = await member();
    const request = { listingId: b.id, from: day(21), to: day(24), guests: 2, acceptLicense: true };
    const other = (await second.call("POST", "/bookings", request)).json().id;
    expect((await get(b.renter, b.bookingId)).amount).toBe(3 * NIGHT);

    expect((await b.renter.call("POST", `/bookings/${b.bookingId}/accept`)).statusCode).toBe(409);
    expect((await b.owner.call("POST", `/bookings/${b.bookingId}/accept`)).statusCode).toBe(204);
    expect((await b.owner.call("POST", `/bookings/${other}/accept`)).json().error.code).toBe("dates_taken");
    expect((await (await member()).call("POST", "/bookings", request)).json().error.code).toBe("dates_taken");
  });

  it("geçersiz istekleri reddeder ve yabancıya kiralamayı göstermez", async () => {
    const b = await requested();
    const base = { listingId: b.id, from: day(40), to: day(43), guests: 2, acceptLicense: true };
    const stranger = await member();
    expect((await stranger.call("POST", "/bookings", { ...base, guests: 9 })).statusCode).toBe(400);
    expect((await stranger.call("POST", "/bookings", { ...base, to: day(41) })).statusCode).toBe(400);
    expect((await stranger.call("POST", "/bookings", { ...base, acceptLicense: false })).statusCode).toBe(400);
    expect((await b.owner.call("POST", "/bookings", base)).json().error.code).toBe("own_listing");
    expect((await stranger.call("GET", `/bookings/${b.bookingId}`)).statusCode).toBe(404);
    expect((await stranger.call("POST", `/bookings/${b.bookingId}/accept`)).statusCode).toBe(404);
    expect((await client().call("GET", `/bookings/${b.bookingId}`)).statusCode).toBe(401);
  });

  it("24 saat yanıtlanmayan talep ve ödenmeyen kabul düşer, tarihler açılır", async () => {
    const silent = await requested();
    const unpaid = await requested();
    await unpaid.owner.call("POST", `/bookings/${unpaid.bookingId}/accept`);
    expect(await jobs(later(25))).toEqual([]);
    expect((await get(silent.renter, silent.bookingId)).status).toBe("expired");
    expect((await get(unpaid.renter, unpaid.bookingId)).status).toBe("expired");
    expect((await client().call("GET", `/listings/${unpaid.id}/calendar`)).json()).toEqual([]);
  });
});

describe("ödeme", () => {
  it("parayı havuzda tutar, sahibin payı tutarın tamamıdır ve çağrı tekrarlanabilir", async () => {
    const b = await paid();
    await callback(b.token);
    const view = await get(b.renter, b.bookingId);
    expect(view.status).toBe("confirmed");
    expect(view.payment).toMatchObject({ status: "held", refunded: 0 });
    const p = (await payment(b.bookingId))!;
    expect([p.amount, p.ownerAmount]).toEqual([3 * NIGHT, 3 * NIGHT]);
    const events = await conn.db.select().from(s.paymentEvents).where(eq(s.paymentEvents.paymentId, p.id));
    expect(events.map((e) => e.toStatus)).toEqual(["pending", "held"]);
    expect((await b.renter.call("POST", `/bookings/${b.bookingId}/payment`, BUYER)).statusCode).toBe(409);
    expect((await get(b.owner, b.bookingId)).payment!.estimatedPayout).toBe(estimatedPayout(today()));
  });

  it("ödenmemiş form kiralamayı kesinleştirmez; geri dönülmeyen ödeme arka planda bulunur", async () => {
    const b = await requested();
    await b.owner.call("POST", `/bookings/${b.bookingId}/accept`);
    const token = await checkout(b.renter, b.bookingId);
    await callback(token);
    expect((await get(b.renter, b.bookingId)).status).toBe("awaiting_payment");
    provider.pay(token);
    await jobs();
    expect((await get(b.renter, b.bookingId)).status).toBe("confirmed");
  });

  it("vazgeçilen eski formdan gelen ödeme geri gönderilir", async () => {
    const b = await requested();
    await b.owner.call("POST", `/bookings/${b.bookingId}/accept`);
    const first = await checkout(b.renter, b.bookingId);
    const second = await checkout(b.renter, b.bookingId);
    provider.pay(second);
    await callback(second);
    provider.pay(first);
    await callback(first);
    expect(provider.transactions.get(`t-${first}`)!.refunded).toBe(3 * NIGHT);
    expect(provider.transactions.get(`t-${second}`)!.refunded).toBe(0);
  });

  it("vazgeçilen formun iadesi başarısız olursa arka planda yeniden denenir", async () => {
    const b = await requested();
    await b.owner.call("POST", `/bookings/${b.bookingId}/accept`);
    const first = await checkout(b.renter, b.bookingId);
    await checkout(b.renter, b.bookingId);
    provider.pay(first);
    const original = provider.refund;
    provider.refund = async () => {
      throw new ProviderRejected("kapalı");
    };
    await callback(first);
    provider.refund = original;
    await jobs();
    await jobs();
    expect(provider.transactions.get(`t-${first}`)!.refunded).toBe(3 * NIGHT);
  });
});

describe("iptal ve iade", () => {
  it("iade oranı teslime kalan güne göre değişir", () => {
    expect(cancellationRefund(1001, "2027-01-20", "2027-01-12", "renter")).toBe(1001);
    expect(cancellationRefund(1001, "2027-01-20", "2027-01-13", "renter")).toBe(500);
    expect(cancellationRefund(1001, "2027-01-20", "2027-01-18", "renter")).toBe(500);
    expect(cancellationRefund(1001, "2027-01-20", "2027-01-19", "renter")).toBe(0);
    expect(cancellationRefund(1001, "2027-01-20", "2027-01-19", "owner")).toBe(1001);
  });

  it.each([
    ["kiracı erken", 20, "renter", 3 * NIGHT, "refunded"],
    ["kiracı 2-7 gün kala", 5, "renter", 1.5 * NIGHT, "approved"],
    ["kiracı son gün", 1, "renter", 0, "approved"],
    ["sahip son gün", 1, "owner", 3 * NIGHT, "refunded"],
  ] as const)("%s iptal ederse", async (_name, from, by, amount, status) => {
    const b = await paid(from);
    expect((await get(b[by], b.bookingId)).refundIfCancelled).toBe(amount);
    expect((await b[by].call("POST", `/bookings/${b.bookingId}/cancel`)).statusCode).toBe(204);
    const p = (await payment(b.bookingId))!;
    expect(p.status).toBe(status);
    expect(await refunded(p.id)).toBe(amount);
    expect((await client().call("GET", `/listings/${b.id}/calendar`)).json()).toEqual([]);
    await jobs();
    expect(await refunded(p.id)).toBe(amount);
  });

  it("reddedilen iade yeniden denenir; sonucu bilinmeyen iade ikinci kez gönderilmez", async () => {
    const rejected = await paid();
    const unknown = await paid();
    const original = provider.refund;
    let calls = 0;
    provider.refund = async () => {
      calls++;
      throw new ProviderRejected("kapalı");
    };
    await rejected.renter.call("POST", `/bookings/${rejected.bookingId}/cancel`);
    provider.refund = async () => {
      throw new Error("zaman aşımı");
    };
    await unknown.renter.call("POST", `/bookings/${unknown.bookingId}/cancel`);
    provider.refund = original;
    expect(calls).toBe(1);
    await jobs();
    expect((await payment(rejected.bookingId))!.status).toBe("refunded");
    expect((await payment(unknown.bookingId))!.status).toBe("held");

    const admin = await member("admin");
    const [waiting] = ((await admin.call("GET", "/admin/payments")).json() as AdminPayments).pendingRefunds;
    expect(waiting!.bookingId).toBe(unknown.bookingId);
    await admin.call("POST", `/admin/refunds/${waiting!.id}/outcome`, { succeeded: true });
    expect((await payment(unknown.bookingId))!.status).toBe("refunded");
  });
});

describe("teslim, onay ve itiraz", () => {
  it("yanlış kodu reddeder; 24 saat sonra onaylar, aktarımı işaretler; iade kodu kiralamayı tamamlar", async () => {
    const b = await pickedUp();
    await jobs(later(23));
    expect((await payment(b.bookingId))!.status).toBe("held");
    await jobs(later(25));
    const p = (await payment(b.bookingId))!;
    expect(p.status).toBe("approved");
    provider.transfer(p.providerTransactionId!);
    await jobs(later(26));
    expect((await payment(b.bookingId))!.status).toBe("transferred");

    const code = (await get(b.renter, b.bookingId)).code!;
    expect(code.kind).toBe("return");
    expect((await b.owner.call("POST", `/bookings/${b.bookingId}/return`, { code: "abc" })).statusCode).toBe(400);
    const wrong = String((Number(code.value) + 1) % 1_000_000).padStart(6, "0");
    expect((await b.owner.call("POST", `/bookings/${b.bookingId}/return`, { code: wrong })).json().error.code).toBe("wrong_code");
    expect((await b.renter.call("POST", `/bookings/${b.bookingId}/return`, { code: code.value })).statusCode).toBe(409);
    expect((await b.owner.call("POST", `/bookings/${b.bookingId}/return`, { code: code.value })).statusCode).toBe(204);
    expect((await get(b.renter, b.bookingId)).status).toBe("completed");
    expect((await client().call("GET", `/owners/${b.owner.id}`)).json().completedRentals).toBe(1);
  });

  it("teslim günü gelmeden kod verilmez", async () => {
    const b = await paid(10);
    expect((await get(b.renter, b.bookingId)).code).toBeNull();
    expect((await get(b.owner, b.bookingId)).actions.pickup).toBe(false);
  });

  it.each([
    ["renter", "refunded", "cancelled"],
    ["owner", "approved", "active"],
  ] as const)("açık itiraz onayı durdurur; karar: %s", async (favor, status, bookingStatus) => {
    const b = await pickedUp();
    const url = `/bookings/${b.bookingId}/disputes`;
    expect((await b.renter.call("POST", url, { reason: "kısa" })).statusCode).toBe(400);
    expect((await b.renter.call("POST", url, { reason: "Buzdolabı çalışmıyor, su pompası bozuk çıktı." })).statusCode).toBe(201);
    expect((await b.renter.upload(`${url}/evidence`, jpeg)).statusCode).toBe(201);
    await jobs(later(48));
    expect((await payment(b.bookingId))!.status).toBe("held");

    const file = (await get(b.owner, b.bookingId)).dispute!.evidence[0]!.replace("/api/v1", "");
    expect((await (await member()).call("GET", file)).statusCode).toBe(404);
    const admin = await member("admin");
    expect((await admin.call("GET", file)).statusCode).toBe(200);
    expect((await b.owner.call("POST", `/admin/bookings/${b.bookingId}/decision`, { favor, note: "inceledik" })).statusCode).toBe(403);
    const res = await admin.call("POST", `/admin/bookings/${b.bookingId}/decision`, { favor, note: "Fotoğraflar incelendi." });
    expect(res.statusCode, res.body).toBe(204);
    await jobs(later(48));
    expect((await payment(b.bookingId))!.status).toBe(status);
    expect((await get(b.renter, b.bookingId)).status).toBe(bookingStatus);
  });

  it("24 saat dolunca itiraz açılamaz; yönetici onayı geri çekip iade edebilir", async () => {
    const b = await pickedUp();
    await conn.db.update(s.handovers).set({ confirmedAt: later(-25) }).where(eq(s.handovers.bookingId, b.bookingId));
    const reason = "Teslimden bir gün sonra fark ettim, ısıtıcı yok.";
    expect((await b.renter.call("POST", `/bookings/${b.bookingId}/disputes`, { reason })).statusCode).toBe(409);
    await jobs();
    expect((await payment(b.bookingId))!.status).toBe("approved");
    const admin = await member("admin");
    await admin.call("POST", `/admin/bookings/${b.bookingId}/decision`, { favor: "renter", note: "Sigorta sorunu çıktı." });
    expect((await payment(b.bookingId))!.status).toBe("refunded");
  });

  it("iade kaydedilmezse kiralama bitişten iki gün sonra tamamlanır", async () => {
    const b = await pickedUp();
    await jobs(later(24 * 6));
    expect((await get(b.renter, b.bookingId)).status).toBe("completed");
  });

  it("teslim fotoğraflarını yalnızca taraflar görür", async () => {
    const b = await paid(0);
    expect((await b.renter.upload(`/bookings/${b.bookingId}/photos/pickup`, jpeg)).statusCode).toBe(201);
    const [handover] = (await get(b.owner, b.bookingId)).handovers;
    const url = handover!.photos[0]!.replace("/api/v1", "");
    expect((await b.owner.call("GET", url)).statusCode).toBe(200);
    expect((await client().call("GET", url)).statusCode).toBe(401);
    expect((await (await member()).call("GET", url)).statusCode).toBe(404);
  });
});

describe("iyzico isteği", () => {
  it("imzalar, sahibin payını tutarın tamamı gönderir ve açık reddi ayırır", async () => {
    const sent: { url: string; headers: Record<string, string>; body: string }[] = [];
    let reply: object = { status: "success", token: "tk", paymentPageUrl: "https://odeme.example/tk" };
    const iyzico = iyzicoProvider({ apiKey: "a", secretKey: "gizli", baseUrl: "https://iyzico.example" }, (async (url, init) => {
      sent.push({ url: String(url), headers: init!.headers as Record<string, string>, body: init!.body as string });
      return new Response(JSON.stringify(reply));
    }) as typeof fetch);
    const buyer = { id: "u", firstName: "A", lastName: "B", email: "a@b.co", phone: "+905320000000", ip: "1.2.3.4", ...BUYER };
    await iyzico.startCheckout({ paymentId: "p1", amount: 1_200_050, subMerchantKey: "k", itemName: "Karavan", callbackUrl: "https://x/cb", buyer });
    const { url, headers, body } = sent[0]!;
    expect(url).toBe("https://iyzico.example/payment/iyzipos/checkoutform/initialize/auth/ecom");
    expect(JSON.parse(body)).toMatchObject({ price: "12000.50", paidPrice: "12000.50", basketItems: [{ subMerchantPrice: "12000.50" }] });
    const random = headers["x-iyzi-rnd"]!;
    const signature = createHmac("sha256", "gizli").update(random + new URL(url).pathname + body).digest("hex");
    expect(Buffer.from(headers.authorization!.replace("IYZWSv2 ", ""), "base64").toString()).toBe(
      `apiKey:a&randomKey:${random}&signature:${signature}`,
    );

    reply = { status: "success", paymentStatus: "SUCCESS", fraudStatus: 0, paymentId: 1, paidPrice: 12000.5, itemTransactions: [{ paymentTransactionId: "9" }] };
    expect(await iyzico.checkout("tk")).toEqual({ paid: false });
    reply = { ...reply, fraudStatus: 1, basketId: "p1" };
    expect(await iyzico.checkout("tk")).toMatchObject({ paid: true, amount: 1_200_050, reference: "p1", transactionId: "9" });
    reply = { status: "failure", errorCode: "1", errorMessage: "olmadı" };
    await expect(iyzico.approve("9")).rejects.toBeInstanceOf(ProviderRejected);
  });

  it("T.C. kimlik numarasını denetler", () => {
    expect(isTcIdentity("10000000146")).toBe(true);
    expect(isTcIdentity("10000000145")).toBe(false);
    expect(isTcIdentity("00000000000")).toBe(false);
  });
});
