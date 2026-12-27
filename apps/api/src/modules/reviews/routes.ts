import { and, eq, isNull, pgError, schema as s } from "@karavan/db";
import { replySchema, reviewSchema } from "@karavan/shared";
import type { FastifyInstance } from "fastify";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { requireUser } from "../auth/sessions";
import { notify } from "../bookings/notify";

export async function reviewRoutes(app: FastifyInstance, ctx: Context) {
  app.post("/bookings/:id/review", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const [booking] = await ctx.db.select().from(s.bookings).where(eq(s.bookings.id, idParam(request.params)));
    if (!booking || (booking.renterId !== user.id && booking.ownerId !== user.id)) throw notFound();
    // Yalnızca kiralamayı tamamlayan kiracı; veritabanı da aynı kuralı uygular.
    if (booking.renterId !== user.id || booking.status !== "completed") {
      throw new AppError(409, "not_allowed", "Yorum yalnızca tamamlanan kiralamanın kiracısına açıktır.");
    }
    const { rating, comment } = parse(reviewSchema, request.body);
    try {
      await ctx.db.insert(s.reviews).values({
        bookingId: booking.id,
        listingId: booking.listingId,
        ownerId: booking.ownerId,
        renterId: user.id,
        rating,
        comment,
      });
    } catch (err) {
      if (pgError(err)?.code === "23505") throw new AppError(409, "already_reviewed", "Bu kiralamayı zaten değerlendirdiniz.");
      throw err;
    }
    notify(ctx, booking.ownerId, booking.id, "Kiracınız yorum yazdı");
    return reply.code(201).send();
  });

  app.post("/reviews/:id/reply", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const id = idParam(request.params);
    const [review] = await ctx.db.select().from(s.reviews).where(eq(s.reviews.id, id));
    if (!review || review.ownerId !== user.id) throw notFound();
    const { reply: text } = parse(replySchema, request.body);
    const updated = await ctx.db
      .update(s.reviews)
      .set({ ownerReply: text, ownerRepliedAt: new Date() })
      .where(and(eq(s.reviews.id, id), isNull(s.reviews.ownerReply)))
      .returning({ id: s.reviews.id });
    if (!updated.length) throw new AppError(409, "already_replied", "Bu yorumu zaten yanıtladınız.");
    notify(ctx, review.renterId, review.bookingId, "Yorumunuza yanıt geldi");
    return reply.code(201).send();
  });
}
