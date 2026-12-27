import { and, desc, eq, pgError, schema as s, sql } from "@karavan/db";
import {
  campCheckSchema,
  type CampCard,
  type CampCheck,
  type CampDesk,
  normalizeVehicleCode,
  today,
} from "@karavan/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import QRCode from "qrcode";
import type { Context } from "../../context";
import { campToken, readCampToken } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { requireUser } from "../auth/sessions";
import { displayName } from "../listings/views";
import { visible } from "./routes";

export const CARD_SECONDS = 60;
const CONFIRM_SECONDS = 300;

/** İndirim yalnızca araç teslim alınmış ve kiralama günleri içindeyken geçerlidir. */
const running = () =>
  and(
    eq(s.bookings.status, "active"),
    sql`${today()}::date between ${s.bookings.startsOn} and ${s.bookings.endsOn}`,
  );

export async function discountRoutes(app: FastifyInstance, ctx: Context) {
  const secret = ctx.config.APP_SECRET;
  const rentals = () =>
    ctx.db
      .select({ b: s.bookings, l: s.listings, v: s.vehicles, renter: s.users })
      .from(s.bookings)
      .innerJoin(s.listings, eq(s.listings.id, s.bookings.listingId))
      .innerJoin(s.vehicles, eq(s.vehicles.id, s.listings.vehicleId))
      .innerJoin(s.users, eq(s.users.id, s.bookings.renterId));

  app.get("/me/camp-card", async (request): Promise<CampCard[]> => {
    const user = await requireUser(ctx, request);
    const rows = await rentals().where(and(eq(s.bookings.renterId, user.id), running()));
    // Jeton iki pencere boyunca geçer: ekran yenilenirken okutulan kod reddedilmez.
    const expires = (Math.floor(Date.now() / 1000 / CARD_SECONDS) + 2) * CARD_SECONDS * 1000;
    return Promise.all(
      rows.map(async ({ b, l, v }) => ({
        bookingId: b.id,
        vehicleCode: v.code!,
        listingTitle: l.title,
        from: b.startsOn,
        to: b.endsOn,
        qr: await QRCode.toDataURL(
          `${new URL("/dogrulama", ctx.config.WEB_URL)}?kod=${campToken(secret, "card", b.id, expires)}`,
          { width: 320, margin: 2 },
        ),
      })),
    );
  });

  /** Üyenin işlettiği kamp alanı; başkasınınki "yok" sayılır. */
  async function ownDesk(request: FastifyRequest, campsiteId: string) {
    const user = await requireUser(ctx, request);
    const [campsite] = await ctx.db
      .select()
      .from(s.campsites)
      .where(and(eq(s.campsites.id, campsiteId), eq(s.campsites.operatorId, user.id), visible()));
    if (!campsite) throw notFound();
    ctx.limit(`camp:${user.id}`, 120, 600);
    return { user, campsite };
  }

  async function findRental(code: string, purpose: "card" | "confirm") {
    const vehicleCode = normalizeVehicleCode(code);
    let where = vehicleCode ? eq(s.vehicles.code, vehicleCode) : undefined;
    if (!where) {
      const bookingId = readCampToken(secret, purpose, code);
      if (!bookingId) throw new AppError(400, "bad_code", "Kod geçersiz veya süresi dolmuş. Kiracıdan kartı yenilemesini isteyin.");
      where = eq(s.bookings.id, bookingId);
    }
    const [row] = await rentals().where(and(where, running())).orderBy(desc(s.bookings.startsOn)).limit(1);
    if (!row) throw new AppError(404, "no_rental", "Bu araç için bugün süren bir kiralama yok.");
    return row;
  }

  app.post("/camp/check", async (request): Promise<CampCheck> => {
    const body = parse(campCheckSchema, request.body);
    const { user, campsite } = await ownDesk(request, body.campsiteId);
    const { b, v, renter } = await findRental(body.code, "card");
    if (renter.id === user.id) throw new AppError(409, "own_rental", "Kendi kiralamanızı doğrulayamazsınız.");
    const used = await ctx.db
      .select({ id: s.discountUses.id })
      .from(s.discountUses)
      .where(and(eq(s.discountUses.bookingId, b.id), eq(s.discountUses.campsiteId, campsite.id), eq(s.discountUses.usedOn, today())));
    return {
      vehicleCode: v.code!,
      renter: displayName(renter),
      from: b.startsOn,
      to: b.endsOn,
      discountPercent: campsite.discountPercent,
      usedToday: used.length > 0,
      token: campToken(secret, "confirm", b.id, Date.now() + CONFIRM_SECONDS * 1000),
    };
  });

  app.post("/camp/uses", async (request, reply) => {
    const body = parse(campCheckSchema, request.body);
    const { user, campsite } = await ownDesk(request, body.campsiteId);
    const { b, v, renter } = await findRental(body.code, "confirm");
    if (renter.id === user.id) throw new AppError(409, "own_rental", "Kendi kiralamanızı doğrulayamazsınız.");
    try {
      await ctx.db.insert(s.discountUses).values({
        bookingId: b.id,
        campsiteId: campsite.id,
        vehicleCode: v.code!,
        discountPercent: campsite.discountPercent,
        usedOn: today(),
        verifiedBy: user.id,
      });
    } catch (err) {
      if (pgError(err)?.code === "23505") {
        throw new AppError(409, "already_used", "Bu kiralama için bugün indirim zaten kaydedildi.");
      }
      throw err;
    }
    return reply.code(201).send();
  });

  app.get("/camp/desks", async (request): Promise<CampDesk[]> => {
    const user = await requireUser(ctx, request);
    const sites = await ctx.db
      .select({ c: s.campsites, open: sql<boolean>`coalesce(${visible()}, false)` })
      .from(s.campsites)
      .where(eq(s.campsites.operatorId, user.id));
    return Promise.all(
      sites.map(async ({ c, open }) => ({
        id: c.id,
        name: c.name,
        discountPercent: c.discountPercent,
        open,
        uses: await ctx.db
          .select({
            vehicleCode: s.discountUses.vehicleCode,
            usedOn: s.discountUses.usedOn,
            discountPercent: s.discountUses.discountPercent,
          })
          .from(s.discountUses)
          .where(eq(s.discountUses.campsiteId, c.id))
          .orderBy(desc(s.discountUses.createdAt))
          .limit(30),
      })),
    );
  });
}
