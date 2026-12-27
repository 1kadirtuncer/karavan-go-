import {
  type CalendarEntry,
  DOCUMENT_KINDS,
  formatDate,
  formatTL,
  LISTING_STATUS_LABELS,
  type OwnerVehicle,
  VEHICLE_STATUS_LABELS,
  VEHICLE_TYPES,
} from "@karavan/shared";
import Link from "next/link";
import { Action } from "@/components/action";
import { Calendar } from "@/components/calendar";
import { Documents } from "@/components/documents";
import { Upload } from "@/components/upload";
import { VehicleForm } from "@/components/vehicle-form";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { ListingForm } from "./listing-form";
import { PeriodForm } from "./period-form";

export default async function Page({ params }: PageProps<"/karavanlarim/[id]">) {
  const { id } = await params;
  await requireMe(`/karavanlarim/${id}`);
  const vehicle = await get<OwnerVehicle>(`/me/vehicles/${encodeURIComponent(id)}`);
  const { listing } = vehicle;
  const calendar = listing ? await get<CalendarEntry[]>(`/listings/${listing.id}/calendar`) : [];
  const editable = vehicle.status === "draft" || vehicle.status === "rejected";

  return (
    <div className="medium stack">
      <p>
        <Link href="/karavanlarim">‹ Karavanlarım</Link>
      </p>
      <h1>
        {vehicle.brand} {vehicle.model} · {vehicle.plate}
      </h1>
      <p>
        {VEHICLE_TYPES[vehicle.type]} ·{" "}
        <span className={vehicle.status === "approved" ? "badge ok" : "badge"}>
          {VEHICLE_STATUS_LABELS[vehicle.status]}
        </span>{" "}
        {vehicle.code && <strong>{vehicle.code}</strong>}
      </p>
      {vehicle.status === "rejected" && vehicle.reviewNote && <p className="alert">Ret nedeni: {vehicle.reviewNote}</p>}
      {vehicle.status === "approved" && (
        <p>
          <a href={`/api/v1/me/vehicles/${vehicle.id}/sticker`}>Araç etiketini indirin</a> (logo ve araç numarası, 30×12
          cm). Basıp karavanın görünür bir yerine yapıştırın.
        </p>
      )}

      {editable && (
        <section className="card">
          <h2>1. Ruhsat bilgileri</h2>
          <VehicleForm vehicle={vehicle} />
        </section>
      )}
      <section className="card">
        <h2>{editable ? "2. " : ""}Belgeler</h2>
        <Documents items={vehicle.documents} />
        <Upload
          path={`/vehicles/${vehicle.id}/documents`}
          label="Belge (fotoğraf veya PDF)"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          kinds={[
            ["registration", DOCUMENT_KINDS.registration],
            ["insurance", DOCUMENT_KINDS.insurance],
          ]}
        />
        {editable && (
          <>
            <p className="hint">
              Onaya göndermek için ruhsat ve <Link href="/karavanlarim">kimlik belgeniz</Link> yüklü olmalı.
            </p>
            <Action path={`/vehicles/${vehicle.id}/submit`} className="button">
              Onaya gönder
            </Action>
          </>
        )}
      </section>

      <section className="card">
        <h2>İlan {listing && <span className={listing.status === "published" ? "badge ok" : "badge"}>{LISTING_STATUS_LABELS[listing.status]}</span>}</h2>
        {listing && (
          <p className="actions">
            {listing.status === "published" ? (
              <Action path={`/listings/${listing.id}/pause`}>Yayından kaldır</Action>
            ) : (
              <Action path={`/listings/${listing.id}/publish`} className="button small">
                Yayınla
              </Action>
            )}
            <Link href={`/ilan/${listing.id}`}>İlanı görüntüle</Link>
          </p>
        )}
        <ListingForm vehicleId={vehicle.id} listing={listing} />
      </section>

      {listing && (
        <>
          <section className="card">
            <h2>Fotoğraflar</h2>
            <ul className="photos">
              {listing.photos.map((p) => (
                <li key={p.id}>
                  <img src={p.url} alt="" />
                  {p.isCover ? (
                    <span className="badge ok">Kapak</span>
                  ) : (
                    <Action path={`/listings/${listing.id}/photos/${p.id}/cover`} className="link">
                      Kapak yap
                    </Action>
                  )}
                  <Action
                    method="DELETE"
                    path={`/listings/${listing.id}/photos/${p.id}`}
                    className="link"
                    confirm="Fotoğraf silinsin mi?"
                  >
                    Sil
                  </Action>
                </li>
              ))}
            </ul>
            <Upload path={`/listings/${listing.id}/photos`} label="Fotoğraf ekle" accept="image/jpeg,image/png,image/webp" />
          </section>

          <section className="card">
            <h2>Takvim</h2>
            <Calendar entries={calendar} />
            <ul className="plain">
              {calendar.map((c) => (
                <li key={c.id}>
                  {formatDate(c.from)} – {formatDate(c.to)} {c.kind === "booking" ? "(kiralama)" : "(kapalı)"}{" "}
                  {c.kind === "owner" && (
                    <Action method="DELETE" path={`/listings/${listing.id}/calendar/blocks/${c.id}`} className="link">
                      Aç
                    </Action>
                  )}
                </li>
              ))}
            </ul>
            <h3>Tarih kapat</h3>
            <PeriodForm path={`/listings/${listing.id}/calendar/blocks`} button="Tarihleri kapat" />
          </section>

          <section className="card">
            <h2>Sezon fiyatları</h2>
            <ul className="plain">
              {listing.priceRules.map((r) => (
                <li key={r.id}>
                  {formatDate(r.from)} – {formatDate(r.to)}: {formatTL(r.dailyPrice)} / gün{" "}
                  <Action method="DELETE" path={`/listings/${listing.id}/price-rules/${r.id}`} className="link">
                    Sil
                  </Action>
                </li>
              ))}
            </ul>
            <PeriodForm path={`/listings/${listing.id}/price-rules`} button="Sezon fiyatı ekle" price />
          </section>
        </>
      )}
    </div>
  );
}
