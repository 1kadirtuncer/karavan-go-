import type { ConversationThread } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { get } from "@/lib/server-api";
import { requireMe } from "@/lib/session";
import { Chat } from "./chat";

export const metadata: Metadata = { title: "Sohbet" };

export default async function Page({ params }: PageProps<"/mesajlar/[id]">) {
  const { id } = await params;
  await requireMe(`/mesajlar/${encodeURIComponent(id)}`);
  const thread = await get<ConversationThread>(`/conversations/${encodeURIComponent(id)}/messages`);
  return (
    <div className="narrow stack">
      <p className="meta">
        <Link href="/mesajlar">‹ Mesajlar</Link>
      </p>
      <h1>{thread.other.isOwner ? <Link href={`/sahip/${thread.other.id}`}>{thread.other.name}</Link> : thread.other.name}</h1>
      <p>
        <Link href={`/ilan/${thread.listing.id}`}>{thread.listing.title}</Link>
      </p>
      <Chat key={thread.id} initial={thread} />
    </div>
  );
}
