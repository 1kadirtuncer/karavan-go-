import { and, eq, schema as s, sql, type SQL, inArray } from "@karavan/db";
import { cityCenter, type ListingCard, nightsBetween, priceBreakdown, type searchSchema, today } from "@karavan/shared";
import type { z } from "zod";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { parsePeriod, photoUrl } from "./views";

export const PAGE_SIZE = 12;

const FEATURE_COLUMNS = {
  hasHeating: s.listingSpecs.hasHeating,
  hasAirConditioning: s.listingSpecs.hasAirConditioning,
  hasToilet: s.listingSpecs.hasToilet,
  hasShower: s.listingSpecs.hasShower,
  hasKitchen: s.listingSpecs.hasKitchen,
  petsAllowed: s.listingSpecs.petsAllowed,
};

/** Yalnızca gerçekten kiralanabilir ilanlar */
export const visible = and(
  eq(s.listings.status, "published"),
  eq(s.vehicles.status, "approved"),
  sql`${s.users.suspendedAt} is null`,
  sql`exists (select 1 from payout_accounts p where p.owner_id = ${s.vehicles.ownerId} and p.active)`,
)!;

export async function search(ctx: Context, q: z.output<typeof searchSchema>, only: { favoritesOf?: string; ownerId?: string; ids?: string[] } = {}) {
  if (!q.from !== !q.to) throw new AppError(400, "invalid_input", "Alış ve iade tarihini birlikte seçin.");
  if (q.from && q.to && (q.to <= q.from || q.from < today() || nightsBetween(q.from, q.to) > 90)) {
    throw new AppError(400, "invalid_input", "Tarihler bugünden sonra ve en fazla 90 gün olmalı.");
  }

  const where: SQL[] = [visible];
  let distance = sql<number | null>`null::float`;
  if (q.city) {
    const c = cityCenter(q.city)!;
    const point = sql`st_setsrid(st_makepoint(${c.x}, ${c.y}), 4326)::geography`;
    distance = sql<number>`(st_distance(${s.listings.location}::geography, ${point}) / 1000)::float`;
    where.push(
      q.radiusKm
        ? sql`st_dwithin(${s.listings.location}::geography, ${point}, ${q.radiusKm * 1000})`
        : eq(s.listings.city, q.city),
    );
  }
  if (q.from && q.to) {
    where.push(sql`not exists (select 1 from calendar_blocks c where c.listing_id = ${s.listings.id}
      and c.period && daterange(${q.from}::date, ${q.to}::date) and (c.expires_at is null or c.expires_at > now()))`);
    where.push(sql`${s.listings.minDays} <= ${nightsBetween(q.from, q.to)}`);
  }
  // Motorlu karavanda yolcu sayısı hem yatağa hem koltuğa sığmalı; çekme karavanda yalnızca yatağa.
  if (q.guests) {
    where.push(sql`${s.listingSpecs.beds} >= ${q.guests}
      and (${s.vehicles.type} = 'towed' or coalesce(${s.listingSpecs.seats}, ${s.listingSpecs.beds}) >= ${q.guests})`);
  }
  if (q.minPrice !== undefined) where.push(sql`${s.listings.dailyPrice} >= ${q.minPrice}`);
  if (q.maxPrice !== undefined) where.push(sql`${s.listings.dailyPrice} <= ${q.maxPrice}`);
  if (q.type.length) where.push(inArray(s.vehicles.type, q.type));
  for (const f of q.feature) where.push(eq(FEATURE_COLUMNS[f], true));
  if (q.automatic) where.push(eq(s.listingSpecs.transmission, "automatic"));
  if (q.solar) where.push(sql`${s.listingSpecs.solarW} > 0`);
  if (q.licenseB) {
    where.push(sql`${s.vehicles.maxMassKg} <= case when ${s.vehicles.type} = 'towed' then 750 else 3500 end`);
  }
  if (only.ids) where.push(inArray(s.listings.id, only.ids));
  if (only.ownerId) where.push(eq(s.vehicles.ownerId, only.ownerId));
  if (only.favoritesOf) {
    where.push(
      sql`exists (select 1 from favorites f where f.listing_id = ${s.listings.id} and f.user_id = ${only.favoritesOf})`,
    );
  }

  const order =
    q.sort === "price"
      ? sql`${s.listings.dailyPrice} asc`
      : q.sort === "rating"
        ? sql`${s.listings.ratingAverage} desc nulls last, ${s.listings.ratingCount} desc`
        : sql`${s.listings.createdAt} desc`;
  const page = q.page ?? 1;

  const rows = await ctx.db
    .select({
      l: s.listings,
      type: s.vehicles.type,
      code: s.vehicles.code,
      beds: s.listingSpecs.beds,
      distance,
      cover: sql<string | null>`(select file_key from listing_photos p where p.listing_id = ${s.listings.id}
        order by p.is_cover desc, p.position, p.created_at limit 1)`,
      count: sql<number>`(count(*) over ())::int`,
    })
    .from(s.listings)
    .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
    .innerJoin(s.listingSpecs, eq(s.listingSpecs.listingId, s.listings.id))
    .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
    .where(and(...where))
    .orderBy(order, sql`${s.listings.id}`)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const rules =
    q.from && rows.length
      ? await ctx.db.select().from(s.priceRules).where(inArray(s.priceRules.listingId, rows.map((r) => r.l.id)))
      : [];

  const items: ListingCard[] = rows.map(({ l, type, code, beds, distance, cover }) => ({
    id: l.id,
    title: l.title,
    vehicleCode: code!,
    type,
    city: l.city,
    district: l.district,
    dailyPrice: l.dailyPrice,
    beds,
    coverUrl: cover ? photoUrl(cover) : null,
    ratingAverage: l.ratingAverage === null ? null : Number(l.ratingAverage),
    ratingCount: l.ratingCount,
    distanceKm: distance === null ? null : Math.round(distance),
    total:
      q.from && q.to
        ? priceBreakdown(
            l.dailyPrice,
            rules.filter((r) => r.listingId === l.id).map((r) => ({ ...parsePeriod(r.period), dailyPrice: r.dailyPrice })),
            q.from,
            q.to,
          ).reduce((sum, n) => sum + n.price, 0)
        : null,
  }));
  const total = rows[0]?.count ?? 0;
  return { items, total, page, pages: Math.ceil(total / PAGE_SIZE) };
}
