import { and, eq, inArray, isNull, ne, or, schema as s, sql } from "@karavan/db";
import {
  type ChatMessage,
  type ConversationInfo,
  type ConversationSummary,
  type ConversationThread,
  messageSchema,
} from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { createHub } from "../../lib/hub";
import { idParam, notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { requireUser, type User } from "../auth/sessions";
import { visible } from "../listings/search";
import { displayName, photoUrl } from "../listings/views";

const PAGE = 50;
type Conversation = typeof s.conversations.$inferSelect;

export async function chatRoutes(app: FastifyInstance, ctx: Context) {
  const hub = createHub();
  const otherId = (c: Conversation, user: User) => (c.renterId === user.id ? c.ownerId : c.renterId);
  const mineOnly = (userId: string) => or(eq(s.conversations.renterId, userId), eq(s.conversations.ownerId, userId))!;

  /** Sohbeti yalnızca iki tarafı görebilir. */
  async function ownConversation(user: User, id: string) {
    const [row] = await ctx.db
      .select()
      .from(s.conversations)
      .where(and(eq(s.conversations.id, id), mineOnly(user.id)));
    if (!row) throw notFound();
    return row;
  }

  async function describe(user: User, rows: Conversation[]): Promise<ConversationInfo[]> {
    if (!rows.length) return [];
    const [listings, people] = await Promise.all([
      ctx.db
        .select({
          id: s.listings.id,
          title: s.listings.title,
          cover: sql<string | null>`(select file_key from listing_photos p where p.listing_id = ${s.listings.id}
            order by p.is_cover desc, p.position, p.created_at limit 1)`,
        })
        .from(s.listings)
        .where(inArray(s.listings.id, rows.map((c) => c.listingId))),
      ctx.db.select().from(s.users).where(inArray(s.users.id, rows.map((c) => otherId(c, user)))),
    ]);
    return rows.map((c) => {
      const listing = listings.find((l) => l.id === c.listingId)!;
      const other = people.find((p) => p.id === otherId(c, user))!;
      return {
        id: c.id,
        listing: { id: listing.id, title: listing.title, coverUrl: listing.cover ? photoUrl(listing.cover) : null },
        other: { id: other.id, name: displayName(other), isOwner: other.id === c.ownerId },
      };
    });
  }

  const toMessage = (m: typeof s.messages.$inferSelect, user: User): ChatMessage => ({
    id: m.id,
    body: m.body,
    mine: m.senderId === user.id,
    createdAt: m.createdAt.toISOString(),
    readAt: m.readAt?.toISOString() ?? null,
  });

  function assertCanWrite(user: User) {
    if (!user.phoneVerifiedAt) {
      throw new AppError(409, "phone_unverified", "Mesaj göndermek için önce telefonunuzu doğrulayın.");
    }
    ctx.limit(`message:${user.id}`, 60, 600);
  }

  async function deliver(conversation: Conversation, sender: User, body: string) {
    const to = otherId(conversation, sender);
    const [recipient] = await ctx.db.select().from(s.users).where(eq(s.users.id, to));
    if (recipient!.suspendedAt) throw new AppError(409, "recipient_unavailable", "Bu üyeye mesaj gönderilemiyor.");

    const { message, firstUnread } = await ctx.db.transaction(async (tx) => {
      // Satır kilidi, aynı anda gelen iki mesajın iki e-posta üretmesini engeller.
      await tx
        .select({ id: s.conversations.id })
        .from(s.conversations)
        .where(eq(s.conversations.id, conversation.id))
        .for("no key update");
      const unread = await tx
        .select({ id: s.messages.id })
        .from(s.messages)
        .where(
          and(eq(s.messages.conversationId, conversation.id), eq(s.messages.senderId, sender.id), isNull(s.messages.readAt)),
        )
        .limit(1);
      const [created] = await tx
        .insert(s.messages)
        .values({ conversationId: conversation.id, senderId: sender.id, body, createdAt: sql`clock_timestamp()` })
        .returning();
      await tx
        .update(s.conversations)
        .set({ lastMessageAt: created!.createdAt })
        .where(eq(s.conversations.id, conversation.id));
      return { message: created!, firstUnread: !unread.length };
    });

    const event = { type: "message", conversationId: conversation.id } as const;
    hub.send(to, event);
    hub.send(sender.id, event);
    // Okunmamış mesaj zaten varsa yeni e-posta gönderilmez.
    if (firstUnread) {
      void ctx.messenger
        .email(
          recipient!.email,
          "Yeni mesajınız var",
          `${displayName(sender)} size mesaj gönderdi: ${new URL(`/mesajlar/${conversation.id}`, ctx.config.WEB_URL)}`,
        )
        .catch((err) => app.log.error({ err }, "mesaj bildirimi gönderilemedi"));
    }
    return toMessage(message, sender);
  }

  app.post("/listings/:id/conversations", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const listingId = idParam(request.params);
    const { body } = parse(messageSchema, request.body);
    assertCanWrite(user);

    const find = async () =>
      (
        await ctx.db
          .select()
          .from(s.conversations)
          .where(and(eq(s.conversations.listingId, listingId), eq(s.conversations.renterId, user.id)))
      )[0];
    let conversation = await find();
    if (!conversation) {
      // Yeni sohbet yalnızca yayındaki ilana açılır.
      const [listing] = await ctx.db
        .select({ ownerId: s.vehicles.ownerId })
        .from(s.listings)
        .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
        .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
        .where(and(eq(s.listings.id, listingId), visible));
      if (!listing) throw notFound();
      if (listing.ownerId === user.id) throw new AppError(409, "own_listing", "Kendi ilanınıza mesaj gönderemezsiniz.");
      ctx.limit(`conversation:${user.id}`, 20, 86_400);
      await ctx.db
        .insert(s.conversations)
        .values({ listingId, renterId: user.id, ownerId: listing.ownerId })
        .onConflictDoNothing();
      conversation = (await find())!;
    }
    await deliver(conversation, user, body);
    return reply.code(201).send({ id: conversation.id });
  });

  app.get("/conversations", async (request): Promise<ConversationSummary[]> => {
    const user = await requireUser(ctx, request);
    const rows = await ctx.db
      .select()
      .from(s.conversations)
      .where(and(mineOnly(user.id), sql`${s.conversations.lastMessageAt} is not null`))
      .orderBy(sql`${s.conversations.lastMessageAt} desc`)
      .limit(100);
    if (!rows.length) return [];
    const ids = rows.map((c) => c.id);
    const [info, last, unread] = await Promise.all([
      describe(user, rows),
      ctx.db
        .selectDistinctOn([s.messages.conversationId])
        .from(s.messages)
        .where(inArray(s.messages.conversationId, ids))
        .orderBy(s.messages.conversationId, sql`${s.messages.createdAt} desc`),
      ctx.db
        .select({ id: s.messages.conversationId, count: sql<number>`count(*)::int` })
        .from(s.messages)
        .where(and(inArray(s.messages.conversationId, ids), ne(s.messages.senderId, user.id), isNull(s.messages.readAt)))
        .groupBy(s.messages.conversationId),
    ]);
    return info.map((c) => {
      const m = last.find((x) => x.conversationId === c.id);
      return {
        ...c,
        lastMessage: m
          ? { body: m.body.slice(0, 140), mine: m.senderId === user.id, createdAt: m.createdAt.toISOString() }
          : null,
        unread: unread.find((u) => u.id === c.id)?.count ?? 0,
      };
    });
  });

  app.get("/conversations/:id/messages", async (request): Promise<ConversationThread> => {
    const user = await requireUser(ctx, request);
    const conversation = await ownConversation(user, idParam(request.params));
    const { before } = parse(z.object({ before: z.uuid().optional() }), request.query);
    const older = before
      ? sql`(${s.messages.createdAt}, ${s.messages.id}) < (select created_at, id from messages
          where id = ${before} and conversation_id = ${conversation.id})`
      : undefined;
    const rows = await ctx.db
      .select()
      .from(s.messages)
      .where(and(eq(s.messages.conversationId, conversation.id), older))
      .orderBy(sql`${s.messages.createdAt} desc, ${s.messages.id} desc`)
      .limit(PAGE + 1);
    const [info] = await describe(user, [conversation]);
    return {
      ...info!,
      hasMore: rows.length > PAGE,
      messages: rows.slice(0, PAGE).reverse().map((m) => toMessage(m, user)),
    };
  });

  app.post("/conversations/:id/messages", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const conversation = await ownConversation(user, idParam(request.params));
    const { body } = parse(messageSchema, request.body);
    assertCanWrite(user);
    return reply.code(201).send(await deliver(conversation, user, body));
  });

  app.post("/conversations/:id/read", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const conversation = await ownConversation(user, idParam(request.params));
    const read = await ctx.db
      .update(s.messages)
      .set({ readAt: new Date() })
      .where(
        and(eq(s.messages.conversationId, conversation.id), ne(s.messages.senderId, user.id), isNull(s.messages.readAt)),
      )
      .returning({ id: s.messages.id });
    if (read.length) {
      const event = { type: "read", conversationId: conversation.id } as const;
      hub.send(otherId(conversation, user), event);
      hub.send(user.id, event);
    }
    return reply.code(204).send();
  });

  app.get("/me/unread", async (request) => {
    const user = await requireUser(ctx, request);
    const [row] = await ctx.db
      .select({ count: sql<number>`count(*)::int` })
      .from(s.messages)
      .innerJoin(s.conversations, eq(s.conversations.id, s.messages.conversationId))
      .where(and(mineOnly(user.id), ne(s.messages.senderId, user.id), isNull(s.messages.readAt)));
    return { count: row!.count };
  });

  const webOrigin = new URL(ctx.config.WEB_URL).origin;
  const users = new WeakMap<FastifyRequest, User>();
  app.get(
    "/ws",
    {
      websocket: true,
      preValidation: async (request) => {
        // Tarayıcı WebSocket'te her zaman Origin gönderir; başka sitenin bağlanmasını engeller.
        if (request.headers.origin !== webOrigin) {
          throw new AppError(403, "bad_origin", "Bu adresten istek kabul edilmiyor.");
        }
        users.set(request, await requireUser(ctx, request));
      },
    },
    (socket, request) => {
      const user = users.get(request)!;
      hub.add(user.id, socket);
      let alive = true;
      socket.on("pong", () => (alive = true));
      const ping = setInterval(() => {
        if (!alive) return socket.terminate();
        alive = false;
        socket.ping();
      }, 30_000);
      socket.on("close", () => clearInterval(ping));

      let lastTyping = 0;
      socket.on("message", async (data) => {
        if (Date.now() - lastTyping < 1000) return;
        lastTyping = Date.now();
        try {
          const { conversationId } = z
            .object({ type: z.literal("typing"), conversationId: z.uuid() })
            .parse(JSON.parse(String(data)));
          const conversation = await ownConversation(user, conversationId);
          hub.send(otherId(conversation, user), { type: "typing", conversationId });
        } catch {
          // Geçersiz veya yetkisiz bildirim yok sayılır.
        }
      });
    },
  );
}
