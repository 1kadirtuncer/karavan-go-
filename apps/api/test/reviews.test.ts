import { eq, schema as s } from "@karavan/db";
import type { BookingDetail, OwnerProfile, ReviewPage } from "@karavan/shared";
import { describe, expect, it } from "vitest";
import { client, conn, day, member, published } from "./helpers";

type Member = Awaited<ReturnType<typeof member>>;

/** Yorum kuralları yalnızca kiralamanın durumuna bakar; tamamlanma akışı bookings.test.ts'te. */
async function booking(ad: Awaited<ReturnType<typeof published>>, status: "completed" | "active" = "completed", offset = 10) {
  const renter = await member();
  const res = await renter.call("POST", "/bookings", {
    listingId: ad.id,
    from: day(offset),
    to: day(offset + 3),
    guests: 2,
    acceptLicense: true,
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  await conn.db.update(s.bookings).set({ status }).where(eq(s.bookings.id, id));
  return { renter, id };
}

const review = (who: Member, bookingId: string, rating: unknown = 4, comment = "Temiz ve bakımlı bir karavandı.") =>
  who.call("POST", `/bookings/${bookingId}/review`, { rating, comment });
const view = async (who: Member, id: string) => (await who.call("GET", `/bookings/${id}`)).json() as BookingDetail;

describe("yorum", () => {
  it("yalnızca tamamlanan kiralamanın kiracısı bir kez yazar", async () => {
    const ad = await published();
    const running = await booking(ad, "active");
    expect((await review(running.renter, running.id)).statusCode).toBe(409);
    const done = await booking(ad);
    expect((await review(ad.owner, done.id)).statusCode).toBe(409);
    expect((await review(await member(), done.id)).statusCode).toBe(404);
    expect((await review(done.renter, done.id, 6)).statusCode).toBe(400);
    expect((await review(done.renter, done.id, 5, "kısa")).statusCode).toBe(400);
    expect((await view(done.renter, done.id)).actions.review).toBe(true);
    expect((await review(done.renter, done.id)).statusCode).toBe(201);
    expect((await review(done.renter, done.id)).json().error.code).toBe("already_reviewed");
    expect((await view(done.renter, done.id)).actions.review).toBe(false);
  });

  it("puan ilanın ve sahibin ortalamasına yansır; sahip bir kez yanıtlar", async () => {
    const ad = await published();
    const first = await booking(ad);
    const second = await booking(ad, "completed", 20);
    await review(first.renter, first.id, 5);
    await review(second.renter, second.id, 2);

    const listing = (await client().call("GET", `/listings/${ad.id}`)).json();
    expect(listing).toMatchObject({ ratingAverage: 3.5, ratingCount: 2 });
    const owner = (await client().call("GET", `/owners/${ad.owner.id}`)).json() as OwnerProfile;
    expect(owner).toMatchObject({ ratingAverage: 3.5, ratingCount: 2 });

    const page = (await client().call("GET", `/listings/${ad.id}/reviews`)).json() as ReviewPage;
    expect(page.items.map((r) => r.rating)).toEqual([2, 5]);
    expect(page.items[0]!.author).toBe("Ali D.");
    expect(JSON.stringify(page)).not.toContain("Demir");
    expect((await client().call("GET", `/owners/${ad.owner.id}/reviews`)).json().items).toHaveLength(2);

    const url = `/reviews/${page.items[0]!.id}/reply`;
    expect((await first.renter.call("POST", url, { reply: "Teşekkürler" })).statusCode).toBe(404);
    expect((await view(ad.owner, second.id)).actions.reply).toBe(true);
    expect((await ad.owner.call("POST", url, { reply: "Geri bildiriminiz için teşekkürler." })).statusCode).toBe(201);
    expect((await ad.owner.call("POST", url, { reply: "Bir daha" })).json().error.code).toBe("already_replied");
    expect((await view(second.renter, second.id)).review!.reply).toBe("Geri bildiriminiz için teşekkürler.");
  });

  it("yayında olmayan ilanın yorumları yabancıya kapalıdır; yorumlar sayfalanır", async () => {
    const ad = await published();
    for (let i = 0; i < 11; i++) {
      const b = await booking(ad, "completed", 10 + i * 4);
      await review(b.renter, b.id);
    }
    const url = `/listings/${ad.id}/reviews`;
    const first = (await client().call("GET", url)).json() as ReviewPage;
    expect([first.items.length, first.hasMore]).toEqual([10, true]);
    const second = (await client().call("GET", `${url}?page=2`)).json() as ReviewPage;
    expect([second.items.length, second.hasMore]).toEqual([1, false]);
    await ad.owner.call("POST", `/listings/${ad.id}/pause`);
    expect((await client().call("GET", url)).statusCode).toBe(404);
  });
});
