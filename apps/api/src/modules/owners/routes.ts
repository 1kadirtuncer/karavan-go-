import { and, eq, or, schema as s, sql } from "@karavan/db";
import { ownerBioSchema, type OwnerProfile, searchSchema } from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Context } from "../../context";
import { idParam, notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { currentUser, requireUser } from "../auth/sessions";
import { search } from "../listings/search";
import { displayName } from "../listings/views";
import { reviewPage } from "../reviews/views";

/** İlk mesaj ile sahibin ilk yanıtı arasındaki sürenin son 90 günlük ortancası (dakika). */
async function responseMinutes(ctx: Context, ownerId: string) {
  const { rows } = await ctx.db.execute<{ minutes: number | null }>(sql`
    select percentile_cont(0.5) within group (order by extract(epoch from (r.at - f.at)) / 60)::float as minutes
    from conversations c
    cross join lateral (select min(created_at) as at from messages
      where conversation_id = c.id and sender_id = c.renter_id) f
    cross join lateral (select min(created_at) as at from messages
      where conversation_id = c.id and sender_id = c.owner_id and created_at > f.at) r
    where c.owner_id = ${ownerId} and f.at > now() - interval '90 days' and r.at is not null`);
  const minutes = rows[0]?.minutes;
  return minutes === null || minutes === undefined ? null : Math.round(minutes);
}

export async function ownerRoutes(app: FastifyInstance, ctx: Context) {
  /** İlanı olmayan üyenin profili yalnızca kendisine, sohbet ettiği kişiye ve yöneticiye açıktır. */
  async function readableOwner(request: FastifyRequest) {
    const id = idParam(request.params);
    const viewer = await currentUser(ctx, request);
    const [row] = await ctx.db
      .select({ u: s.users, o: s.ownerProfiles })
      .from(s.users)
      .leftJoin(s.ownerProfiles, eq(s.ownerProfiles.userId, s.users.id))
      .where(eq(s.users.id, id));
    if (!row || row.u.suspendedAt) throw notFound();

    const { items } = await search(ctx, parse(searchSchema, {}), { ownerId: id });
    if (!items.length && viewer?.id !== id && viewer?.role !== "admin") {
      const talked = viewer
        ? await ctx.db
            .select({ id: s.conversations.id })
            .from(s.conversations)
            .where(
              or(
                and(eq(s.conversations.ownerId, id), eq(s.conversations.renterId, viewer.id)),
                and(eq(s.conversations.renterId, id), eq(s.conversations.ownerId, viewer.id)),
              ),
            )
            .limit(1)
        : [];
      if (!talked.length) throw notFound();
    }

    return { id, u: row.u, o: row.o, items };
  }

  app.get("/owners/:id/reviews", async (request) => {
    const { id } = await readableOwner(request);
    return reviewPage(ctx, { ownerId: id }, request.query);
  });

  app.get("/owners/:id", async (request): Promise<OwnerProfile> => {
    const { id, u, o, items } = await readableOwner(request);
    return {
      id: u.id,
      name: displayName(u),
      bio: o?.bio ?? "",
      verified: o?.status === "approved",
      memberSince: u.createdAt.toISOString(),
      responseMinutes: await responseMinutes(ctx, id),
      ratingAverage: o?.ratingAverage == null ? null : Number(o.ratingAverage),
      ratingCount: o?.ratingCount ?? 0,
      completedRentals: o?.completedRentals ?? 0,
      listings: items,
    };
  });

  app.patch("/me/owner-profile", async (request, reply) => {
    const user = await requireUser(ctx, request);
    const { bio } = parse(ownerBioSchema, request.body);
    await ctx.db
      .insert(s.ownerProfiles)
      .values({ userId: user.id, bio })
      .onConflictDoUpdate({ target: s.ownerProfiles.userId, set: { bio, updatedAt: new Date() } });
    return reply.code(204).send();
  });
}
