import { inArray, schema as s } from "@karavan/db";
import { describe, expect, it } from "vitest";
import { purgeExpired } from "../src/modules/retention";
import { conn, ctx, member } from "./helpers";

describe("veri saklama", () => {
  it("yalnızca süresi geçen kayıtları siler", async () => {
    const me = await member();
    const userId = (await me.call("GET", "/me")).json().id as string;
    const age = (days: number) => new Date(Date.now() - days * 86_400_000);
    const threads = await conn.db
      .insert(s.aiThreads)
      .values([
        { visitorHash: "a", updatedAt: age(31) },
        { visitorHash: "b", updatedAt: age(29) },
        { userId, updatedAt: age(31) },
        { userId, updatedAt: age(366) },
      ])
      .returning({ id: s.aiThreads.id });
    const ids = threads.map((t) => t.id);
    await conn.db.insert(s.aiMessages).values({ threadId: ids[0]!, role: "user", content: {} });

    await purgeExpired(ctx);
    const left = await conn.db.select().from(s.aiThreads).where(inArray(s.aiThreads.id, ids));
    expect(left.map((t) => t.id).sort()).toEqual([ids[1]!, ids[2]!].sort());
    expect((await me.call("GET", "/me")).statusCode).toBe(200);
    await purgeExpired(ctx, new Date(Date.now() + 31 * 86_400_000));
    expect((await me.call("GET", "/me")).statusCode).toBe(401);
  });
});
