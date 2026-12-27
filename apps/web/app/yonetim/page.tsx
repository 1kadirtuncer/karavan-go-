import { formatPhone, requiredLicense, type ReviewQueue, VEHICLE_TYPES, type AdminPayments } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Action } from "@/components/action";
import { Documents } from "@/components/documents";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { Payments } from "./payments";
import { RejectForm } from "./reject-form";

export const metadata: Metadata = { title: "Yönetim" };

export default async function Page() {
  const me = await requireMe("/yonetim");
  if (me.role !== "admin") notFound();
  const [queue, payments] = await Promise.all([
    get<ReviewQueue>("/admin/reviews-queue"),
    get<AdminPayments>("/admin/payments"),
  ]);
  return (
    <div className="medium stack">
      <p>
        <Link href="/yonetim/kamp-alanlari">Kamp alanlarını yönet ›</Link>
      </p>
      <h1>Onay bekleyenler</h1>
      <h2>Kimlikler ({queue.identities.length})</h2>
      {queue.identities.map((d) => (
        <section key={d.id} className="card">
          <p>
            {d.owner.name} · {formatPhone(d.owner.phone)}
          </p>
          <Documents items={[d]} />
          <Action path={`/admin/documents/${d.id}/decision`} body={{ approve: true }} className="button small">
            Kimliği onayla
          </Action>
          <RejectForm path={`/admin/documents/${d.id}/decision`} extra={{ approve: false }} />
        </section>
      ))}
      <h2>Karavanlar ({queue.vehicles.length})</h2>
      {queue.vehicles.map((v) => (
        <section key={v.id} className="card">
          <h3>
            {v.brand} {v.model} · {v.plate}
          </h3>
          <p>
            {VEHICLE_TYPES[v.type]}, {v.modelYear} · {v.maxMassKg} kg ({requiredLicense(v.type, v.maxMassKg)}) · gövde
            kodu: {v.bodyCode ?? "yok"}
          </p>
          <p>
            Sahip: {v.owner.name} · {formatPhone(v.owner.phone)}
          </p>
          {v.documents.map((d) => (
            <div key={d.id} className="actions">
              <Documents items={[d]} />
              {d.status === "pending" && (
                <Action path={`/admin/documents/${d.id}/decision`} body={{ approve: true }}>
                  Belgeyi onayla
                </Action>
              )}
            </div>
          ))}
          <Action path={`/admin/vehicles/${v.id}/approve`} className="button">
            Karavanı onayla ve numara ver
          </Action>
          <RejectForm path={`/admin/vehicles/${v.id}/reject`} />
        </section>
      ))}
      <Payments data={payments} />
    </div>
  );
}
