import { eq, schema as s } from "@karavan/db";
import { updateMeSchema } from "@karavan/shared";
import type { FastifyInstance } from "fastify";
import type { Context } from "../../context";
import { parse } from "../../lib/validate";
import { requireUser, toMe } from "../auth/sessions";

export async function userRoutes(app: FastifyInstance, ctx: Context) {
  app.get("/me", async (request) => toMe(await requireUser(ctx, request)));

  app.patch("/me", async (request) => {
    const user = await requireUser(ctx, request);
    const input = parse(updateMeSchema, request.body);
    const phoneChanged = input.phone !== undefined && input.phone !== user.phone;
    const [updated] = await ctx.db
      .update(s.users)
      .set({ ...input, ...(phoneChanged && { phoneVerifiedAt: null }) })
      .where(eq(s.users.id, user.id))
      .returning();
    return toMe(updated!);
  });
}
