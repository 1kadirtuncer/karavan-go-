import { type AdminCampsite, CAMPSITE_STATUS } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Action } from "@/components/action";
import { Upload } from "@/components/upload";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { CampsiteForm, OperatorForm } from "../campsite-form";

export const metadata: Metadata = { title: "Kamp alanını düzenle" };

export default async function Page({ params }: PageProps<"/yonetim/kamp-alanlari/[id]">) {
  const { id } = await params;
  if ((await requireMe("/yonetim/kamp-alanlari")).role !== "admin") notFound();
  const site = await get<AdminCampsite>(`/admin/campsites/${encodeURIComponent(id)}`);
  const path = `/admin/campsites/${site.id}`;
  return (
    <div className="medium stack">
      <p className="meta">
        <Link href="/yonetim/kamp-alanlari">‹ Kamp alanları</Link>
      </p>
      <h1>{site.name}</h1>
      <p>
        <span className="badge">{CAMPSITE_STATUS[site.status]}</span>
      </p>
      <div className="actions">
        {site.status !== "active" && (
          <Action path={`${path}/status`} body={{ status: "active" }} className="button small">
            Yayınla
          </Action>
        )}
        {site.status === "active" && (
          <Action path={`${path}/status`} body={{ status: "ended" }} confirm="Anlaşma bitti olarak işaretlensin mi?">
            Anlaşmayı bitir
          </Action>
        )}
      </div>
      <section className="card">
        <h2>Bilgiler</h2>
        <CampsiteForm site={site} />
      </section>
      <section className="card">
        <h2>Fotoğraflar</h2>
        <ul className="photos">
          {site.photos.map((p, i) => (
            <li key={p.name}>
              <img src={p.url} alt={`Fotoğraf ${i + 1}`} />
              <Action method="DELETE" path={`${path}/photos/${p.name}`} confirm="Fotoğraf silinsin mi?">
                Sil
              </Action>
            </li>
          ))}
        </ul>
        <Upload path={`${path}/photos`} label="Fotoğraf" accept="image/jpeg,image/png,image/webp" />
      </section>
      <section className="card">
        <h2>İşletme hesabı</h2>
        <OperatorForm site={site} />
      </section>
    </div>
  );
}
