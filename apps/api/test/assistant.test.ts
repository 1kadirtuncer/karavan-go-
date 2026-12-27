import { asc, eq, schema as s } from "@karavan/db";
import { type AssistantEvent, type AssistantState, VISITOR_DAILY_MESSAGES } from "@karavan/shared";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { AssistantModel, ModelReply, ModelRequest } from "../src/integrations/assistant";
import { createLimiter } from "../src/lib/rate-limit";
import { SYSTEM } from "../src/modules/assistant/routes";
import { runTool, TOOLS } from "../src/modules/assistant/tools";
import { app, conn, ctx, day, member, published } from "./helpers";

type Step = (request: ModelRequest) => Partial<ModelReply> & { text?: string };
const requests: ModelRequest[] = [];
let script: Step[] = [];

const fake: AssistantModel = {
  async reply(request, onText) {
    requests.push(structuredClone(request));
    const step = script.shift();
    if (!step) throw new Error("senaryoda adım kalmadı");
    const { text, content = [], stop_reason } = step(request);
    if (text) onText(text);
    return {
      content: [...(text ? [{ type: "text" as const, text, citations: null }] : []), ...content],
      stop_reason: stop_reason ?? (content.length ? "tool_use" : "end_turn"),
      usage: { input_tokens: 10, output_tokens: 5 },
    };
  },
};
const say = (text: string): Step => () => ({ text });
const use = (name: string, input: unknown): Step => () => ({
  content: [{ type: "tool_use", id: `t${Math.random()}`, name, input }] as ModelReply["content"],
});

beforeAll(() => {
  ctx.assistant = fake;
});
afterEach(() => {
  expect(script).toEqual([]);
  script = [];
  requests.length = 0;
});

async function ask(text: string, opts: { cookie?: string; threadId?: string; ip?: string } = {}) {
  const res = await app.inject({
    method: "POST",
    url: "/api/v1/assistant/messages",
    payload: { text, threadId: opts.threadId },
    headers: opts.cookie ? { cookie: opts.cookie } : {},
    remoteAddress: opts.ip ?? "127.0.0.1",
  });
  const events = res.body
    .split("\n\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)) as AssistantEvent);
  const done = events.find((e) => e.type === "done");
  return { res, events, threadId: done?.type === "done" ? done.threadId : undefined };
}
const state = async (cookie?: string) =>
  (await app.inject({ url: "/api/v1/assistant", headers: cookie ? { cookie } : {} })).json() as AssistantState;
const results = (request: ModelRequest) => request.messages.at(-1)!.content as { content: string; is_error?: boolean }[];

describe("asistan", () => {
  it("arama yapar, kartları veritabanından çizer ve sohbeti saklar", async () => {
    const ad = await published({ city: "Muğla", district: "Fethiye" });
    const me = await member();
    script = [
      use("ilan_ara", { il: "Muğla", alis: day(20), iade: day(23), kisi: 4 }),
      (r) => {
        const found = JSON.parse(results(r)[0]!.content);
        expect(found.ilanlar).toMatchObject([{ id: ad.id, gunluk_tl: 4000, toplam_tl: 12000, ehliyet: "B", donanim: ["Duş"] }]);
        return use("ilan_kartlari_goster", { ilan_idleri: [ad.id], alis: day(20), iade: day(23) })(r);
      },
      say("Fethiye'deki karavan size uyuyor."),
    ];
    const first = await ask("Fethiye'de 4 kişilik karavan", { cookie: me.cookie });
    expect(first.res.headers["content-type"]).toContain("text/event-stream");
    expect(first.events.map((e) => e.type)).toEqual(["status", "status", "cards", "text", "done"]);
    const cards = first.events.find((e) => e.type === "cards");
    expect(cards).toMatchObject({ cards: { from: day(20), items: [{ id: ad.id, total: 1_200_000 }] } });
    expect(requests[0]!.system).toBe(SYSTEM);
    expect(requests[0]!.messages[0]!.content).toMatchObject([{ text: expect.stringContaining("<bugun>") }, { text: "Fethiye'de 4 kişilik karavan" }]);

    const view = await state(me.cookie);
    expect(view.messages).toMatchObject([
      { role: "user", text: "Fethiye'de 4 kişilik karavan" },
      { role: "assistant", text: "Fethiye'deki karavan size uyuyor.", cards: { items: [{ id: ad.id }] } },
    ]);

    // İkinci soruda geçmiş araç çağrılarıyla birlikte aynen gider.
    script = [say("Rica ederim.")];
    await ask("Teşekkürler", { cookie: me.cookie, threadId: first.threadId });
    const sent = requests.at(-1)!.messages;
    expect(sent.slice(0, 5)).toEqual([...requests[2]!.messages]);
    expect(sent).toHaveLength(7);
    const rows = await conn.db.select().from(s.aiMessages).where(eq(s.aiMessages.threadId, first.threadId!)).orderBy(asc(s.aiMessages.createdAt));
    expect(rows.map((r) => r.role)).toEqual(Array.from({ length: 8 }, (_, i) => (i % 2 ? "assistant" : "user")));
  });

  it("başkasının sohbeti açılmaz; ziyaretçi kendi çereziyle devam eder", async () => {
    script = [say("Merhaba!")];
    const first = await ask("Merhaba", { ip: "10.0.0.1" });
    const cookie = String(first.res.headers["set-cookie"]).split(";")[0]!;
    expect(cookie).toContain("karavan_ziyaretci=");
    expect((await state(cookie)).messages).toHaveLength(2);
    expect((await state()).messages).toEqual([]);
    const other = await member();
    expect((await ask("x", { cookie: other.cookie, threadId: first.threadId })).res.statusCode).toBe(404);
    expect((await ask("x", { threadId: first.threadId })).res.statusCode).toBe(404);
  });

  it("geçersiz araç girdisi hata sonucu olur; reddedilen veya yarım yanıt kaydedilmez", async () => {
    const me = await member();
    script = [
      use("ilan_ara", { il: "Atlantis" }),
      (r) => {
        expect(results(r)[0]!.is_error).toBe(true);
        return { text: "Hangi ilde arayayım?" };
      },
    ];
    const ok = await ask("Ara", { cookie: me.cookie });
    for (const stop_reason of ["refusal", "max_tokens"] as const) {
      script = [(r) => ({ ...use("ilan_ara", {})(r), stop_reason })];
      const bad = await ask("Devam", { cookie: me.cookie, threadId: ok.threadId });
      expect(bad.events.at(-1)?.type).toBe("error");
    }
    expect((await state(me.cookie)).messages).toHaveLength(2);
    expect(await runTool(ctx, "sil", {})).toMatchObject({ isError: true });
    expect(await runTool(ctx, "ilan_ara", { alis: day(5) })).toMatchObject({ isError: true });
    expect(await runTool(ctx, "ilan_kartlari_goster", { ilan_idleri: ["00000000-0000-4000-8000-000000000000"] })).toMatchObject({ isError: true });
    expect(JSON.parse((await runTool(ctx, "bilgi_bankasi_ara", { konu: "iptal" })).content).source).toBeTruthy();
    expect(TOOLS.map((t) => t.input_schema.type)).toEqual(["object", "object", "object", "object"]);
  });

  it("ziyaretçi günlük sınırı aşamaz; anahtar yoksa kapalıdır", async () => {
    const limit = ctx.limit;
    ctx.limit = createLimiter();
    for (let i = 0; i < VISITOR_DAILY_MESSAGES; i++) {
      script = [say("tamam")];
      await ask("soru", { ip: "10.0.0.9" });
    }
    expect((await ask("soru", { ip: "10.0.0.9" })).res.statusCode).toBe(429);
    ctx.limit = limit;
    ctx.assistant = null;
    expect((await ask("soru")).res.statusCode).toBe(503);
    expect((await state()).available).toBe(false);
    ctx.assistant = fake;
  });
});
