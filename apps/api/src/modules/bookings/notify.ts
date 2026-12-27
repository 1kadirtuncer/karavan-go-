import { eq, schema as s } from "@karavan/db";
import type { Context } from "../../context";

/** E-posta gönderimi başarısız olsa da işlem tamamlanmış sayılır. */
export function notify(ctx: Context, userId: string, bookingId: string, subject: string) {
  void (async () => {
    const [user] = await ctx.db.select().from(s.users).where(eq(s.users.id, userId));
    await ctx.messenger.email(user!.email, subject, `Ayrıntılar: ${new URL(`/kiralamalarim/${bookingId}`, ctx.config.WEB_URL)}`);
  })().catch((err) => console.error("bildirim gönderilemedi", err));
}
