import { and, asc, eq, inArray, isNull, pgError, schema as s } from "@karavan/db";
import type { ReviewQueue } from "@karavan/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Context } from "../../context";
import { AppError } from "../../lib/errors";
import { idParam, notFound } from "../../lib/params";
import { parse } from "../../lib/validate";
import { requireAdmin } from "../auth/sessions";
import { toDocument } from "../listings/views";
import { toOwnerVehicle } from "../vehicles/owner-view";

const noteSchema = z.object({
  note: z.string({ error: "Ret nedenini yazın." }).trim().min(5, "Ret nedenini yazın.").max(500),
});
const decisionSchema = z.discriminatedUnion("approve", [
  z.object({ approve: z.literal(true) }),
  noteSchema.extend({ approve: z.literal(false) }),
]);

const ownerInfo = (u: typeof s.users.$inferSelect) => ({
  id: u.id,
  name: `${u.firstName} ${u.lastName}`,
  phone: u.phone,
});

export async function adminRoutes(app: FastifyInstance, ctx: Context) {
  app.get("/admin/reviews-queue", async (request): Promise<ReviewQueue> => {
    await requireAdmin(ctx, request);
    const vehicles = await ctx.db
      .select({ v: s.vehicles, u: s.users })
      .from(s.vehicles)
      .innerJoin(s.users, eq(s.users.id, s.vehicles.ownerId))
      .where(eq(s.vehicles.status, "submitted"))
      .orderBy(asc(s.vehicles.updatedAt))
      .limit(50);
    const identities = await ctx.db
      .select({ d: s.documents, u: s.users })
      .from(s.documents)
      .innerJoin(s.users, eq(s.users.id, s.documents.userId))
      .where(and(isNull(s.documents.vehicleId), eq(s.documents.status, "pending")))
      .orderBy(asc(s.documents.createdAt))
      .limit(50);
    return {
      vehicles: await Promise.all(
        vehicles.map(async ({ v, u }) => ({ ...(await toOwnerVehicle(ctx, v, null)), owner: ownerInfo(u) })),
      ),
      identities: identities.map(({ d, u }) => ({ ...toDocument(d), owner: ownerInfo(u) })),
    };
  });

  app.post("/admin/documents/:id/decision", async (request, reply) => {
    const admin = await requireAdmin(ctx, request);
    const input = parse(decisionSchema, request.body);
    await ctx.db.transaction(async (tx) => {
      const [doc] = await tx
        .update(s.documents)
        .set({
          status: input.approve ? "approved" : "rejected",
          reviewNote: input.approve ? null : input.note,
          reviewedBy: admin.id,
        })
        .where(eq(s.documents.id, idParam(request.params)))
        .returning();
      if (!doc) throw notFound();
      // Kimliği onaylanan üyenin profili "doğrulanmış" olur.
      if (doc.kind === "identity" && input.approve) {
        const verified = { status: "approved" as const, verifiedAt: new Date() };
        await tx
          .insert(s.ownerProfiles)
          .values({ userId: doc.userId, ...verified })
          .onConflictDoUpdate({ target: s.ownerProfiles.userId, set: verified });
      }
    });
    return reply.code(204).send();
  });

  app.post("/admin/vehicles/:id/approve", async (request) => {
    await requireAdmin(ctx, request);
    const id = idParam(request.params);
    const [v] = await ctx.db.select().from(s.vehicles).where(eq(s.vehicles.id, id));
    if (!v) throw notFound();
    const docs = await ctx.db
      .select()
      .from(s.documents)
      .where(and(eq(s.documents.userId, v.ownerId), eq(s.documents.status, "approved")));
    if (!docs.some((d) => d.vehicleId === v.id && d.kind === "registration")) {
      throw new AppError(409, "needs_registration", "Önce ruhsat belgesini onaylayın.");
    }
    if (!docs.some((d) => d.kind === "identity")) {
      throw new AppError(409, "needs_identity", "Önce sahibin kimliğini onaylayın.");
    }
    try {
      const [updated] = await ctx.db
        .update(s.vehicles)
        .set({ status: "approved", reviewNote: null })
        .where(and(eq(s.vehicles.id, id), inArray(s.vehicles.status, ["submitted"])))
        .returning();
      if (!updated) throw new AppError(409, "not_submitted", "Karavan onay beklemiyor.");
      return { code: updated.code };
    } catch (err) {
      if (pgError(err)?.constraint === "vehicles_plate_key") {
        throw new AppError(409, "plate_taken", "Bu plaka onaylı başka bir karavanda kayıtlı.");
      }
      throw err;
    }
  });

  app.post("/admin/vehicles/:id/reject", async (request, reply) => {
    await requireAdmin(ctx, request);
    const { note } = parse(noteSchema, request.body);
    const updated = await ctx.db
      .update(s.vehicles)
      .set({ status: "rejected", reviewNote: note })
      .where(and(eq(s.vehicles.id, idParam(request.params)), eq(s.vehicles.status, "submitted")))
      .returning();
    if (!updated.length) throw new AppError(409, "not_submitted", "Karavan onay beklemiyor.");
    return reply.code(204).send();
  });
}
