import { type ReviewPage, stars } from "@karavan/shared";
import Link from "next/link";

export const rating = (average: number | null, count: number) =>
  count ? `★ ${average?.toLocaleString("tr-TR")} (${count} yorum)` : "Henüz yorum yok";

export const Stars = ({ value }: { value: number }) => (
  <span className="stars" role="img" aria-label={`5 üzerinden ${value} puan`}>
    {stars(value)}
  </span>
);

/** `href` bir sayfa numarasının adresini verir. */
export function Reviews({ data, page, href }: { data: ReviewPage; page: number; href: (page: number) => string }) {
  return (
    <>
      <ul className="reviews">
        {data.items.map((r) => (
          <li key={r.id}>
            <p>
              <Stars value={r.rating} /> <strong>{r.author}</strong>{" "}
              <span className="meta">
                {new Date(r.createdAt).toLocaleDateString("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" })}
              </span>
            </p>
            <p className="pre">{r.comment}</p>
            {r.reply && (
              <blockquote>
                <strong>Sahibin yanıtı</strong>
                <p className="pre">{r.reply}</p>
              </blockquote>
            )}
          </li>
        ))}
      </ul>
      {(page > 1 || data.hasMore) && (
        <p className="actions">
          {page > 1 && <Link href={href(page - 1)}>‹ Daha yeni yorumlar</Link>}
          {data.hasMore && <Link href={href(page + 1)}>Daha eski yorumlar ›</Link>}
        </p>
      )}
    </>
  );
}
