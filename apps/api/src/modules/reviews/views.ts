import { and, desc, eq, schema as s } from "@karavan/db";
import { type Review, type ReviewPage, REVIEWS_PER_PAGE } from "@karavan/shared";
import { z } from "zod";
import type { Context } from "../../context";
import { parse } from "../../lib/validate";
import { displayName } from "../listings/views";

export const toReview = (r: typeof s.reviews.$inferSelect, author: { firstName: string; lastName: string }): Review => ({
  id: r.id,
  rating: r.rating,
  comment: r.comment,
  author: displayName(author),
  createdAt: r.createdAt.toISOString(),
  reply: r.ownerReply,
});

const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });

export async function reviewPage(ctx: Context, of: { listingId: string } | { ownerId: string }, query: unknown): Promise<ReviewPage> {
  const { page } = parse(pageSchema, query);
  const rows = await ctx.db
    .select({ r: s.reviews, u: s.users })
    .from(s.reviews)
    .innerJoin(s.users, eq(s.users.id, s.reviews.renterId))
    .where(and("listingId" in of ? eq(s.reviews.listingId, of.listingId) : eq(s.reviews.ownerId, of.ownerId)))
    .orderBy(desc(s.reviews.createdAt), desc(s.reviews.id))
    .limit(REVIEWS_PER_PAGE + 1)
    .offset((page - 1) * REVIEWS_PER_PAGE);
  return {
    items: rows.slice(0, REVIEWS_PER_PAGE).map(({ r, u }) => toReview(r, u)),
    hasMore: rows.length > REVIEWS_PER_PAGE,
  };
}
