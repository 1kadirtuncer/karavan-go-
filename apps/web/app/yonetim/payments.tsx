import { type AdminPayments, formatDate, formatTL, PAYMENT_LABELS } from "@karavan/shared";
import Link from "next/link";
import { Action } from "@/components/action";
import { DecisionForm } from "./decision-form";

export function Payments({ data }: { data: AdminPayments }) {
  return (
    <>
      <h2>Açık itirazlar ({data.disputes.length})</h2>
      {data.disputes.map((d) => (
        <section key={d.id} className="card">
          <p>
            {d.openedBy} · {formatTL(d.amount)}
          </p>
          <p className="pre">{d.reason}</p>
          <ul className="photos">
            {d.evidence.map((url, i) => (
              <li key={url}>
                <a href={url} target="_blank">
                  <img src={url} alt={`Kanıt ${i + 1}`} />
                </a>
              </li>
            ))}
          </ul>
          <DecisionForm bookingId={d.bookingId} />
        </section>
      ))}
      <h2>Teslim kaydı olmayanlar ({data.stuck.length})</h2>
      {data.stuck.map((b) => (
        <section key={b.bookingId} className="card">
          <p>
            {b.title} · {formatDate(b.from)} – {formatDate(b.to)} · {formatTL(b.amount)}
          </p>
          <DecisionForm bookingId={b.bookingId} />
        </section>
      ))}
      <h2>Teyit bekleyen iadeler ({data.pendingRefunds.length})</h2>
      {data.pendingRefunds.map((r) => (
        <section key={r.id} className="card">
          <p>
            {formatTL(r.amount)} iadenin yanıtı alınamadı. Ödeme kuruluşu panelinden kontrol edin. Kiralama: {r.bookingId}
          </p>
          <div className="actions">
            <Action path={`/admin/refunds/${r.id}/outcome`} body={{ succeeded: true }} confirm="İade gerçekleşmiş olarak işaretlensin mi?">
              Gerçekleşmiş
            </Action>
            <Action path={`/admin/refunds/${r.id}/outcome`} body={{ succeeded: false }} confirm="İade yeniden gönderilsin mi?">
              Gerçekleşmemiş, yeniden gönder
            </Action>
          </div>
        </section>
      ))}
      <h2>Son ödemeler</h2>
      <ul className="plain">
        {data.payments.map((p) => (
          <li key={p.bookingId}>
            {p.title} · {formatTL(p.amount)} · <span className="badge">{PAYMENT_LABELS[p.status]}</span>{" "}
            {(p.status === "held" || p.status === "approved") && (
              <details>
                <summary>İade et</summary>
                <DecisionForm bookingId={p.bookingId} refundOnly />
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
