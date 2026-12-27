import { eq, schema as s } from "@karavan/db";
import type { ChatEvent, ConversationSummary, ConversationThread, OwnerProfile } from "@karavan/shared";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { app, client, conn, emails, member, published } from "./helpers";

const send = (from: Awaited<ReturnType<typeof member>>, url: string, body: string) => from.call("POST", url, { body });
const unread = async (who: Awaited<ReturnType<typeof member>>) => (await who.call("GET", "/me/unread")).json().count;

async function started() {
  const ad = await published();
  const renter = await member();
  const res = await send(renter, `/listings/${ad.id}/conversations`, "Merhaba, müsait mi?");
  expect(res.statusCode).toBe(201);
  return { ...ad, renter, conversationId: res.json().id as string };
}

describe("sohbet", () => {
  it("ilan ve kiracı başına tek sohbet açar, geçmişi saklar, okunmamışları sayar", async () => {
    const { id, owner, renter, conversationId } = await started();
    const again = await send(renter, `/listings/${id}/conversations`, "Köpeğim de gelecek.");
    expect(again.json().id).toBe(conversationId);
    expect(await unread(owner)).toBe(2);
    expect(await unread(renter)).toBe(0);

    const [summary] = (await owner.call("GET", "/conversations")).json() as ConversationSummary[];
    expect(summary).toMatchObject({ id: conversationId, unread: 2, other: { isOwner: false, name: "Ali D." } });

    await send(owner, `/conversations/${conversationId}/messages`, "Evet, müsait.");
    await owner.call("POST", `/conversations/${conversationId}/read`);
    expect(await unread(owner)).toBe(0);
    const thread = (await renter.call("GET", `/conversations/${conversationId}/messages`)).json() as ConversationThread;
    expect(thread.messages.map((m) => [m.body, m.mine, m.readAt !== null])).toEqual([
      ["Merhaba, müsait mi?", true, true],
      ["Köpeğim de gelecek.", true, true],
      ["Evet, müsait.", false, false],
    ]);
    expect((await renter.call("GET", `/listings/${id}`)).json().conversationId).toBe(conversationId);
  });

  it("eski mesajları sayfalar", async () => {
    const { renter, conversationId } = await started();
    const url = `/conversations/${conversationId}/messages`;
    for (let i = 1; i <= 55; i++) await send(renter, url, `mesaj ${i}`);
    const last = (await renter.call("GET", url)).json() as ConversationThread;
    expect(last.messages).toHaveLength(50);
    expect(last.hasMore).toBe(true);
    const first = (await renter.call("GET", `${url}?before=${last.messages[0]!.id}`)).json() as ConversationThread;
    expect(first.hasMore).toBe(false);
    expect([...first.messages, ...last.messages].map((m) => m.body)).toEqual([
      "Merhaba, müsait mi?",
      ...Array.from({ length: 55 }, (_, i) => `mesaj ${i + 1}`),
    ]);
  });

  it("üçüncü kişi okuyamaz ve yazamaz; kendi ilanına mesaj gönderilmez", async () => {
    const { id, owner, conversationId } = await started();
    const other = await member();
    const url = `/conversations/${conversationId}/messages`;
    expect((await other.call("GET", url)).statusCode).toBe(404);
    expect((await send(other, url, "selam")).statusCode).toBe(404);
    expect((await other.call("POST", `/conversations/${conversationId}/read`)).statusCode).toBe(404);
    expect((await other.call("GET", "/conversations")).json()).toEqual([]);
    expect((await client().call("GET", url)).statusCode).toBe(401);
    expect((await send(owner, `/listings/${id}/conversations`, "selam")).json().error.code).toBe("own_listing");
  });

  it("boş mesajı ve doğrulanmamış telefonu reddeder; yayından kalkan ilana yeni sohbet açılmaz", async () => {
    const { id, owner, renter, conversationId } = await started();
    const url = `/conversations/${conversationId}/messages`;
    expect((await send(renter, url, "   ")).statusCode).toBe(400);
    await conn.db.update(s.users).set({ phoneVerifiedAt: null }).where(eq(s.users.id, renter.id));
    expect((await send(renter, url, "selam")).json().error.code).toBe("phone_unverified");

    await owner.call("POST", `/listings/${id}/pause`);
    expect((await send(await member(), `/listings/${id}/conversations`, "selam")).statusCode).toBe(404);
    expect((await send(owner, url, "Sonra yazarım.")).statusCode).toBe(201);
  });

  it("okunmamış mesaj varken ikinci e-posta göndermez ve metni e-postaya koymaz", async () => {
    emails.length = 0;
    const { renter, owner, conversationId } = await started();
    await send(renter, `/conversations/${conversationId}/messages`, "gizli-metin");
    expect(emails).toHaveLength(1);
    expect(emails[0]!.text).toContain(`/mesajlar/${conversationId}`);
    expect(emails[0]!.text).not.toContain("müsait");
    await owner.call("POST", `/conversations/${conversationId}/read`);
    await send(renter, `/conversations/${conversationId}/messages`, "bir daha");
    expect(emails).toHaveLength(2);
  });
});

describe("sahip profili", () => {
  it("ilanları ve ilk yanıt süresinin ortancasını gösterir", async () => {
    const { owner, renter, conversationId, id } = await started();
    const profile = async () => (await client().call("GET", `/owners/${owner.id}`)).json() as OwnerProfile;
    expect(await profile()).toMatchObject({ responseMinutes: null, verified: true, completedRentals: 0 });
    expect((await profile()).listings.map((l) => l.id)).toEqual([id]);

    await conn.db
      .update(s.messages)
      .set({ createdAt: new Date(Date.now() - 40 * 60_000) })
      .where(eq(s.messages.senderId, renter.id));
    await send(owner, `/conversations/${conversationId}/messages`, "Merhaba");
    await send(owner, `/conversations/${conversationId}/messages`, "Tekrar merhaba");
    expect((await profile()).responseMinutes).toBe(40);

    expect((await owner.call("PATCH", "/me/owner-profile", { bio: "Urla'da yaşıyorum." })).statusCode).toBe(204);
    expect((await profile()).bio).toBe("Urla'da yaşıyorum.");
    const text = JSON.stringify(await profile());
    expect(text).not.toContain("@ornek.com");
    expect(text).not.toContain("Demir");
  });

  it("ilanı olmayan üyenin profili herkese açık değil", async () => {
    const someone = await member();
    expect((await client().call("GET", `/owners/${someone.id}`)).statusCode).toBe(404);
    expect((await someone.call("GET", `/owners/${someone.id}`)).statusCode).toBe(200);
  });
});

describe("canlı bildirim", () => {
  const origin = "http://localhost:3000";
  let base = "";

  async function connect(cookie: string, from = origin) {
    if (!base) base = (await app.listen({ port: 0, host: "127.0.0.1" })).replace("http", "ws");
    const socket = new WebSocket(`${base}/api/v1/ws`, { headers: { cookie, origin: from } });
    const events: ChatEvent[] = [];
    socket.on("message", (d) => events.push(JSON.parse(String(d))));
    await new Promise<void>((ok, fail) => {
      socket.once("open", () => ok());
      socket.once("error", fail);
    });
    return { socket, events };
  }
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
  };

  it("karşı tarafa mesaj, yazıyor ve okundu bildirir; yabancı site ve oturumsuz bağlanamaz", async () => {
    const { owner, renter, conversationId } = await started();
    await expect(connect("")).rejects.toThrow("401");
    await expect(connect(owner.cookie, "https://kotu-site.example")).rejects.toThrow("403");

    const a = await connect(owner.cookie);
    const b = await connect(renter.cookie);
    await send(renter, `/conversations/${conversationId}/messages`, "gizli");
    await until(() => a.events.length > 0);
    expect(a.events).toEqual([{ type: "message", conversationId }]);

    b.socket.send(JSON.stringify({ type: "typing", conversationId }));
    await until(() => a.events.length > 1);
    expect(a.events[1]).toEqual({ type: "typing", conversationId });

    const stranger = await connect((await member()).cookie);
    stranger.socket.send(JSON.stringify({ type: "typing", conversationId }));
    await owner.call("POST", `/conversations/${conversationId}/read`);
    await until(() => b.events.some((e) => e.type === "read"));
    expect(b.events.some((e) => e.type === "read")).toBe(true);
    expect(a.events.filter((e) => e.type === "typing")).toHaveLength(1);
    expect(stranger.events).toEqual([]);
    for (const s of [a, b, stranger]) s.socket.close();
  });
});
