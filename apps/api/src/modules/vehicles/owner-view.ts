import { asc, desc, eq, schema as s } from "@karavan/db";
import type { OwnerVehicle } from "@karavan/shared";
import type { Context } from "../../context";
import { loadListing, parsePeriod, toDetail, toDocument } from "../listings/views";
import type { User } from "../auth/sessions";

export async function toOwnerVehicle(
  ctx: Context,
  v: typeof s.vehicles.$inferSelect,
  owner: User | null,
): Promise<OwnerVehicle> {
  const documents = await ctx.db
    .select()
    .from(s.documents)
    .where(eq(s.documents.vehicleId, v.id))
    .orderBy(desc(s.documents.createdAt));
  const row = await loadListing(ctx, { vehicleId: v.id });
  let listing: OwnerVehicle["listing"] = null;
  if (row) {
    const rules = await ctx.db
      .select()
      .from(s.priceRules)
      .where(eq(s.priceRules.listingId, row.l.id))
      .orderBy(asc(s.priceRules.period));
    listing = {
      ...(await toDetail(ctx, row, owner)),
      priceRules: rules.map((r) => ({ id: r.id, ...parsePeriod(r.period), dailyPrice: r.dailyPrice })),
    };
  }
  return {
    id: v.id,
    code: v.code,
    plate: v.plate,
    type: v.type,
    brand: v.brand,
    model: v.model,
    modelYear: v.modelYear,
    bodyCode: v.bodyCode,
    maxMassKg: v.maxMassKg,
    status: v.status,
    reviewNote: v.reviewNote,
    documents: documents.map(toDocument),
    listing,
  };
}
