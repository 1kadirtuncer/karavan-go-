import type { ConversationSummary } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { RefreshOnMessage } from "@/components/refresh-on-message";
import { formatMoment } from "@/lib/moment";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";

export const metadata: Metadata = { title: "Mesajlar" };

export default async function Page() {
  await requireMe("/mesajlar");
  const conversations = await get<ConversationSummary[]>("/conversations");
  return (
    <div className="narrow stack">
      <RefreshOnMessage />
      <h1>Mesajlar</h1>
      {!conversations.length && (
        <p>
          Henüz mesajınız yok. Bir <Link href="/ilanlar">ilanı</Link> açıp sahibine yazabilirsiniz.
        </p>
      )}
      <ul className="plain stack">
        {conversations.map((c) => (
          <li key={c.id}>
            <Link href={`/mesajlar/${c.id}`} className="card row-link conversation">
              {c.listing.coverUrl ? <img src={c.listing.coverUrl} alt="" /> : <div className="no-photo" />}
              <div>
                <strong>{c.other.name}</strong> {c.unread > 0 && <span className="count">{c.unread}</span>}
                <p className="meta clip">{c.listing.title}</p>
                {c.lastMessage && (
                  <p className="clip">
                    {c.lastMessage.mine && "Siz: "}
                    {c.lastMessage.body}
                  </p>
                )}
                {c.lastMessage && <p className="meta">{formatMoment(c.lastMessage.createdAt)}</p>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
