import {
  BOOKING_LABELS,
  type BookingDetail,
  DISPUTE_HOURS,
  formatDate,
  formatPhone,
  formatTL,
  PAYMENT_LABELS,
} from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Action } from "@/components/action";
import { Stars } from "@/components/reviews";
import { Upload } from "@/components/upload";
import { formatMoment } from "@/lib/moment";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { DisputeForm, HandoverForm, PaymentForm, ReplyForm, ReviewForm } from "./forms";

export const metadata: Metadata = { title: "Kiralama" };

const HANDOVER = { pickup: "Teslim", return: "İade" } as const;
const DISPUTE = {
  open: "İnceleniyor",
  owner_favored: "Sahip haklı bulundu",
  renter_favored: "Kiracı haklı bulundu",
  withdrawn: "Geri çekildi",
} as const;

const Photos = ({ urls, label }: { urls: string[]; label: string }) =>
  urls.length > 0 && (
    <ul className="photos">
      {urls.map((url, i) => (
        <li key={url}>
          <a href={url} target="_blank">
            <img src={url} alt={`${label} ${i + 1}`} />
          </a>
        </li>
      ))}
    </ul>
  );

export default async function Page({ params }: PageProps<"/kiralamalarim/[id]">) {
  const { id } = await params;
  await requireMe(`/kiralamalarim/${encodeURIComponent(id)}`);
  const b = await get<BookingDetail>(`/bookings/${encodeURIComponent(id)}`);
  const path = `/bookings/${b.id}`;
  const owner = b.role === "owner";
  const { actions, payment, dispute } = b;
  const cancelText =
    b.refundIfCancelled === null
      ? "Talep iptal edilsin mi?"
      : `Kiralama iptal edilsin mi? Kiracıya ${formatTL(b.refundIfCancelled)} iade edilir.`;

  return (
    <div className="narrow stack">
      <p className="meta">
        <Link href="/kiralamalarim">‹ Kiralamalar</Link>
      </p>
      <h1>
        <Link href={`/ilan/${b.listing.id}`}>{b.listing.title}</Link>
      </h1>
      <p>
        <span className="badge">{BOOKING_LABELS[b.status]}</span> {b.listing.vehicleCode}
      </p>

      <section className="card">
        <dl>
          <dt>Tarih</dt>
          <dd>
            {formatDate(b.from)} – {formatDate(b.to)} ({b.nights.length} gün)
          </dd>
          <dt>Kişi</dt>
          <dd>{b.guests}</dd>
          <dt>Toplam</dt>
          <dd>{formatTL(b.amount)}</dd>
          <dt>{owner ? "Kiracı" : "Sahip"}</dt>
          <dd>
            {owner ? b.otherName : <Link href={`/sahip/${b.otherId}`}>{b.otherName}</Link>}
            {b.otherPhone && <> · {formatPhone(b.otherPhone)}</>}
          </dd>
          {payment && (
            <>
              <dt>Ödeme</dt>
              <dd>
                <span className="badge ok">{PAYMENT_LABELS[payment.status]}</span>
                {payment.refunded > 0 && <> · {formatTL(payment.refunded)} iade edildi</>}
                {payment.refundPending && <> · iade işleniyor</>}
              </dd>
            </>
          )}
          {payment?.estimatedPayout && (
            <>
              <dt>Tahmini aktarım</dt>
              <dd>{formatDate(payment.estimatedPayout)}</dd>
            </>
          )}
          {b.cancelReason && (
            <>
              <dt>İptal nedeni</dt>
              <dd>{b.cancelReason}</dd>
            </>
          )}
        </dl>
      </section>

      {b.status === "requested" && (
        <p className="notice">
          {owner ? "Talebi" : "Sahip talebinizi"} {formatMoment(b.respondBy!)} tarihine kadar{" "}
          {owner ? "yanıtlayın." : "yanıtlamazsa talep düşer."}
        </p>
      )}
      {actions.accept && (
        <div className="actions">
          <Action path={`${path}/accept`} className="button">
            Kabul et
          </Action>
          <Action path={`${path}/reject`} confirm="Talep reddedilsin mi?">
            Reddet
          </Action>
        </div>
      )}
      {b.status === "awaiting_payment" && owner && (
        <p className="notice">Kiracının ödemesi {formatMoment(b.respondBy!)} tarihine kadar bekleniyor.</p>
      )}
      {actions.pay && (
        <section className="card">
          <h2>Ödeme</h2>
          <p>
            {formatMoment(b.respondBy!)} tarihine kadar ödeyin. Para teslimden {DISPUTE_HOURS} saat sonrasına kadar ödeme
            kuruluşunda bekler.
          </p>
          <PaymentForm id={b.id} amount={b.amount} />
        </section>
      )}

      {!owner && b.status === "active" && (
        <p className="notice">
          Anlaşmalı kamp alanlarında indirim için <Link href="/kamp-karti">indirim kartınızı</Link> gösterin.
        </p>
      )}

      {b.code && (
        <section className="card">
          <h2>{HANDOVER[b.code.kind]} kodu</h2>
          <p className="code">{b.code.value}</p>
          <p>
            {b.code.kind === "pickup"
              ? "Aracı kontrol edip fotoğrafladıktan sonra bu kodu sahibine söyleyin."
              : "Aracı geri verirken bu kodu sahibine söyleyin."}
          </p>
        </section>
      )}
      {(actions.pickup || actions.return) && (
        <section className="card">
          <h2>{actions.pickup ? "Teslimi kaydet" : "İadeyi kaydet"}</h2>
          <HandoverForm id={b.id} kind={actions.pickup ? "pickup" : "return"} />
        </section>
      )}

      {(["pickup", "return"] as const).map((kind) => {
        const record = b.handovers.find((h) => h.kind === kind);
        const canAdd = actions.addPhoto.includes(kind);
        if (!record && !canAdd) return null;
        return (
          <section key={kind} className="card">
            <h2>{HANDOVER[kind]} kaydı</h2>
            {record?.confirmedAt && (
              <p>
                {formatMoment(record.confirmedAt)}
                {record.odometerKm !== null && ` · ${record.odometerKm.toLocaleString("tr-TR")} km`}
                {record.fuelPercent !== null && ` · yakıt %${record.fuelPercent}`}
              </p>
            )}
            <Photos urls={record?.photos ?? []} label={`${HANDOVER[kind]} fotoğrafı`} />
            {canAdd && <Upload path={`${path}/photos/${kind}`} label="Aracın fotoğrafı" accept="image/jpeg,image/png,image/webp" />}
          </section>
        );
      })}

      {dispute && (
        <section className="card">
          <h2>İtiraz: {DISPUTE[dispute.status]}</h2>
          <p className="pre">{dispute.reason}</p>
          {dispute.decisionNote && <p>Karar notu: {dispute.decisionNote}</p>}
          <Photos urls={dispute.evidence} label="Kanıt fotoğrafı" />
          {dispute.status === "open" && (
            <>
              <Upload path={`${path}/disputes/evidence`} label="Kanıt fotoğrafı ekle" accept="image/jpeg,image/png,image/webp" />
              {dispute.mine && (
                <Action path={`${path}/disputes/withdraw`} confirm="İtiraz geri çekilsin mi?">
                  İtirazı geri çek
                </Action>
              )}
            </>
          )}
        </section>
      )}
      {actions.dispute && (
        <details>
          <summary>Sorun mu var? İtiraz açın</summary>
          <p className="hint">İtiraz açıkken ödeme sahibine onaylanmaz. Kararı yönetici verir.</p>
          <DisputeForm id={b.id} />
        </details>
      )}

      {actions.review && (
        <section className="card">
          <h2>Kiralamayı değerlendirin</h2>
          <p className="hint">Yorumunuz ilanda ve sahibin profilinde adınızla (soyadınızın baş harfiyle) görünür, sonradan değiştirilemez.</p>
          <ReviewForm id={b.id} />
        </section>
      )}
      {b.review && (
        <section className="card">
          <h2>{owner ? "Kiracının yorumu" : "Yorumunuz"}</h2>
          <p>
            <Stars value={b.review.rating} />
          </p>
          <p className="pre">{b.review.comment}</p>
          {b.review.reply && (
            <blockquote>
              <strong>Sahibin yanıtı</strong>
              <p className="pre">{b.review.reply}</p>
            </blockquote>
          )}
          {actions.reply && <ReplyForm reviewId={b.review.id} />}
        </section>
      )}

      {actions.cancel && (
        <div>
          {!owner && b.status === "confirmed" && (
            <p className="hint">Teslime 7 günden fazla varsa tam, 2-7 gün arası yarı iade; 2 günden az kala iade yok.</p>
          )}
          <Action path={`${path}/cancel`} confirm={cancelText}>
            {b.status === "requested" ? "Talebi geri çek" : "Kiralamayı iptal et"}
          </Action>
        </div>
      )}
    </div>
  );
}
