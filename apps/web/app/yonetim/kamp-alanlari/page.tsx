import { type AdminCampsite, CAMPSITE_STATUS } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { CampsiteForm } from "./campsite-form";

export const metadata: Metadata = { title: "Kamp alanları yönetimi" };

export default async function Page() {
  if ((await requireMe("/yonetim/kamp-alanlari")).role !== "admin") notFound();
  const sites = await get<AdminCampsite[]>("/admin/campsites");
  return (
    <div className="medium stack">
      <p className="meta">
        <Link href="/yonetim">‹ Yönetim</Link>
      </p>
      <h1>Kamp alanları</h1>
      <ul>
        {sites.map((s) => (
          <li key={s.id}>
            <Link href={`/yonetim/kamp-alanlari/${s.id}`}>{s.name}</Link> · {s.city} · %{s.discountPercent} ·{" "}
            {CAMPSITE_STATUS[s.status]}
          </li>
        ))}
      </ul>
      <section className="card">
        <h2>Yeni kamp alanı</h2>
        <CampsiteForm />
      </section>
    </div>
  );
}
