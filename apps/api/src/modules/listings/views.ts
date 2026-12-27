import { and, asc, desc, eq, inArray, schema as s } from "@karavan/db";
import { type DocumentInfo, type ListingDetail, requiredLicense } from "@karavan/shared";
import type { Context } from "../../context";
import type { User } from "../auth/sessions";

export const photoUrl = (key: string) => `/api/v1/files/${key}`;

export const parsePeriod = (period: string) => {
  const [from, to] = period.slice(1, -1).split(",");
  return { from: from!, to: to! };
};
export const toPeriod = (from: string, to: string) => `[${from},${to})`;

export const displayName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName.slice(0, 1)}.`;

export const toDocument = (d: typeof s.documents.$inferSelect): DocumentInfo => ({
  id: d.id,
  kind: d.kind,
  status: d.status,
  note: d.reviewNote,
  url: `/api/v1/documents/${d.id}/file`,
  createdAt: d.createdAt.toISOString(),
});

export async function loadListing(ctx: Context, where: { id: string } | { vehicleId: string }) {
  const [row] = await ctx.db
    .select({ l: s.listings, v: s.vehicles, specs: s.listingSpecs, u: s.users, o: s.ownerProfiles })
    .from(s.listings)
    .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
    .innerJoin(s.listingSpecs, eq(s.listingSpecs.listingId, s.listings.id))
    .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
    .leftJoin(s.ownerProfiles, eq(s.ownerProfiles.userId, s.users.id))
    .where("id" in where ? eq(s.listings.id, where.id) : eq(s.listings.vehicleId, where.vehicleId))
    .orderBy(desc(s.listings.createdAt))
    .limit(1);
  return row ?? null;
}

export async function toDetail(
  ctx: Context,
  row: NonNullable<Awaited<ReturnType<typeof loadListing>>>,
  viewer: User | null,
): Promise<ListingDetail> {
  const { l, v, specs, u, o } = row;
  const photos = await ctx.db
    .select()
    .from(s.listingPhotos)
    .where(eq(s.listingPhotos.listingId, l.id))
    .orderBy(desc(s.listingPhotos.isCover), asc(s.listingPhotos.position), asc(s.listingPhotos.createdAt));
  const favorite = viewer
    ? (
        await ctx.db
          .select({ id: s.favorites.listingId })
          .from(s.favorites)
          .where(and(eq(s.favorites.userId, viewer.id), inArray(s.favorites.listingId, [l.id])))
      ).length > 0
    : false;
  const [conversation] = viewer
    ? await ctx.db
        .select({ id: s.conversations.id })
        .from(s.conversations)
        .where(and(eq(s.conversations.listingId, l.id), eq(s.conversations.renterId, viewer.id)))
    : [];
  const { listingId: _, createdAt: _c, updatedAt: _u, ...specValues } = specs;
  return {
    id: l.id,
    title: l.title,
    description: l.description,
    rules: l.rules,
    depositInfo: l.depositInfo,
    minDays: l.minDays,
    status: l.status,
    dailyPrice: l.dailyPrice,
    city: l.city,
    district: l.district,
    vehicleCode: v.code ?? "",
    type: v.type,
    brand: v.brand,
    model: v.model,
    modelYear: v.modelYear,
    license: requiredLicense(v.type, v.maxMassKg),
    beds: specs.beds,
    specs: specValues,
    photos: photos.map((p) => ({ id: p.id, url: photoUrl(p.fileKey), isCover: p.isCover })),
    coverUrl: photos[0] ? photoUrl(photos[0].fileKey) : null,
    ratingAverage: l.ratingAverage === null ? null : Number(l.ratingAverage),
    ratingCount: l.ratingCount,
    distanceKm: null,
    total: null,
    // Açık adres ve soyad herkese gösterilmez.
    owner: { id: u.id, name: displayName(u), verified: o?.status === "approved" },
    favorite,
    conversationId: conversation?.id ?? null,
  };
}
