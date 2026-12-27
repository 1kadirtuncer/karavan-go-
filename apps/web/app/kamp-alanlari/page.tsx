import type { Campsite } from "@karavan/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { get } from "@/lib/server-api";
import { Explorer } from "./explorer";

export const metadata: Metadata = { title: "Anlaşmalı kamp alanları" };

export default async function Page() {
  const sites = await get<Campsite[]>("/campsites");
  return (
    <div className="stack">
      <h1>Anlaşmalı kamp alanları</h1>
      <p>
        Karavanı teslim aldıktan sonra kiralama süresince bu alanlarda indirimden yararlanırsınız.{" "}
        <Link href="/kamp-karti">İndirim kartım</Link>
      </p>
      <Explorer sites={sites} />
    </div>
  );
}
