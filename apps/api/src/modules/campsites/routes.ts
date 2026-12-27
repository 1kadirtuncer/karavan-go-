import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, or, schema as s, sql } from "@karavan/db";
import {
  type AdminCampsite,
  type Campsite,
  campsiteSchema,
  campsiteStatusSchema,
  MAX_CAMPSITE_PHOTOS,
  operatorSchema,
  today,
} from "@karavan/shared";
import type { FastifyInstance } from "fastify";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { processPhoto, readUpload } from "../../lib/uploads";
import { parse } from "../../lib/validate";
import { requireAdmin } from "../auth/sessions";
import { photoUrl } from "../listings/views";

type Row = typeof s.campsites.$inferSelect;
const PHOTO_NAME = /^[0-9a-f-]{36}\.webp$/;

const toCampsite = (c: Row): Campsite => ({
  id: c.id,
  name: c.name,
  description: c.description,
  city: c.city,
  district: c.district,
  latitude: c.location.y,
  longitude: c.location.x,
  amenities: c.amenities as Campsite["amenities"],
  discountPercent: c.discountPercent,
  phone: c.phone,
  photos: c.photoKeys.map((key) => ({ name: key.split("/").at(-1)!, url: photoUrl(key) })),
});

/** Yayında ve anlaşması süren kamp alanları */
export const visible = () =>
  and(
    eq(s.campsites.status, "active"),
    or(isNull(s.campsites.agreementEndsOn), sql`${s.campsites.agreementEndsOn} >= ${today()}::date`),
  );

const values = (body: unknown) => {
  const { latitude, longitude, phone, agreementEndsOn, ...rest } = parse(campsiteSchema, body);
  return { ...rest, location: { x: longitude, y: latitude }, phone: phone || null, agreementEndsOn: agreementEndsOn || null };
};

export async function campsiteRoutes(app: FastifyInstance, ctx: Context) {
  app.get("/campsites", async (): Promise<Campsite[]> => {
    const rows = await ctx.db.select().from(s.campsites).where(visible()).orderBy(asc(s.campsites.city), asc(s.campsites.name));
    return rows.map(toCampsite);
  });

  app.get("/campsites/:id", async (request): Promise<Campsite> => {
    const [row] = await ctx.db
      .select()
      .from(s.campsites)
      .where(and(eq(s.campsites.id, idParam(request.params)), visible()));
    if (!row) throw notFound();
    return toCampsite(row);
  });

  app.get("/files/campsites/:id/:name", async (request, reply) => {
    const { name } = request.params as { name: string };
    if (!PHOTO_NAME.test(name)) throw notFound();
    const data = await ctx.storage.get(`campsites/${idParam(request.params)}/${name}`);
    if (!data) throw notFound();
    reply.header("content-type", "image/webp");
    return reply.send(data);
  });

  async function adminView(where?: ReturnType<typeof eq>): Promise<AdminCampsite[]> {
    const rows = await ctx.db
      .select({ c: s.campsites, email: s.users.email })
      .from(s.campsites)
      .leftJoin(s.users, eq(s.users.id, s.campsites.operatorId))
      .where(where)
      .orderBy(asc(s.campsites.name));
    return rows.map(({ c, email }) => ({
      ...toCampsite(c),
      status: c.status,
      agreementEndsOn: c.agreementEndsOn,
      operatorEmail: email,
    }));
  }

  app.get("/admin/campsites", async (request) => {
    await requireAdmin(ctx, request);
    return adminView();
  });

  app.get("/admin/campsites/:id", async (request) => {
    await requireAdmin(ctx, request);
    const [row] = await adminView(eq(s.campsites.id, idParam(request.params)));
    if (!row) throw notFound();
    return row;
  });

  app.post("/admin/campsites", async (request, reply) => {
    await requireAdmin(ctx, request);
    const [row] = await ctx.db.insert(s.campsites).values(values(request.body)).returning({ id: s.campsites.id });
    return reply.code(201).send(row);
  });

  async function update(id: string, set: Partial<typeof s.campsites.$inferInsert>) {
    const rows = await ctx.db.update(s.campsites).set(set).where(eq(s.campsites.id, id)).returning({ id: s.campsites.id });
    if (!rows.length) throw notFound();
  }

  app.put("/admin/campsites/:id", async (request, reply) => {
    await requireAdmin(ctx, request);
    await update(idParam(request.params), values(request.body));
    return reply.code(204).send();
  });

  app.post("/admin/campsites/:id/status", async (request, reply) => {
    await requireAdmin(ctx, request);
    await update(idParam(request.params), parse(campsiteStatusSchema, request.body));
    return reply.code(204).send();
  });

  /** İşletme hesabı: doğrulama ekranını yalnızca bu üye kullanır. Boş e-posta görevi kaldırır. */
  app.post("/admin/campsites/:id/operator", async (request, reply) => {
    await requireAdmin(ctx, request);
    const id = idParam(request.params);
    const { email } = parse(operatorSchema, request.body);
    await ctx.db.transaction(async (tx) => {
      const [campsite] = await tx.select().from(s.campsites).where(eq(s.campsites.id, id)).for("update");
      if (!campsite) throw notFound();
      let operatorId: string | null = null;
      if (email) {
        const [user] = await tx.select().from(s.users).where(eq(s.users.email, email.toLowerCase()));
        if (!user) throw new AppError(404, "no_user", "Bu e-postayla bir üye yok. İşletme önce siteye üye olmalı.");
        operatorId = user.id;
        if (user.role === "member") await tx.update(s.users).set({ role: "campsite" }).where(eq(s.users.id, user.id));
      }
      await tx.update(s.campsites).set({ operatorId }).where(eq(s.campsites.id, id));
      const previous = campsite.operatorId;
      if (previous && previous !== operatorId) {
        const others = await tx.select({ id: s.campsites.id }).from(s.campsites).where(eq(s.campsites.operatorId, previous)).limit(1);
        if (!others.length) {
          await tx.update(s.users).set({ role: "member" }).where(and(eq(s.users.id, previous), eq(s.users.role, "campsite")));
        }
      }
    });
    return reply.code(204).send();
  });

  async function changePhotos(id: string, change: (keys: string[]) => string[]) {
    await ctx.db.transaction(async (tx) => {
      const [campsite] = await tx.select().from(s.campsites).where(eq(s.campsites.id, id)).for("update");
      if (!campsite) throw notFound();
      await tx.update(s.campsites).set({ photoKeys: change(campsite.photoKeys) }).where(eq(s.campsites.id, id));
    });
  }

  app.post("/admin/campsites/:id/photos", async (request, reply) => {
    await requireAdmin(ctx, request);
    const id = idParam(request.params);
    const image = await processPhoto((await readUpload(request)).data);
    const key = `campsites/${id}/${randomUUID()}.webp`;
    await ctx.storage.put(key, image);
    try {
      await changePhotos(id, (keys) => {
        if (keys.length >= MAX_CAMPSITE_PHOTOS) {
          throw new AppError(409, "too_many_photos", `En fazla ${MAX_CAMPSITE_PHOTOS} fotoğraf olabilir.`);
        }
        return [...keys, key];
      });
    } catch (err) {
      await ctx.storage.remove(key);
      throw err;
    }
    return reply.code(201).send();
  });

  app.delete("/admin/campsites/:id/photos/:name", async (request, reply) => {
    await requireAdmin(ctx, request);
    const id = idParam(request.params);
    const { name } = request.params as { name: string };
    const key = `campsites/${id}/${name}`;
    await changePhotos(id, (keys) => {
      if (!keys.includes(key)) throw notFound();
      return keys.filter((k) => k !== key);
    });
    await ctx.storage.remove(key);
    return reply.code(204).send();
  });
}
