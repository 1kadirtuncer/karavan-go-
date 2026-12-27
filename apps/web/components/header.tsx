import Link from "next/link";
import { getMe } from "@/lib/session";
import { LogoutButton } from "./logout-button";
import { UnreadLink } from "./unread-link";

export async function Header() {
  const me = await getMe();
  return (
    <header className="header">
      <Link href="/" className="brand">
        <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
          <path d="M2 4a3 3 0 0 1 3-3h13a9 9 0 0 1 9 9v7H2z" fill="currentColor" />
          <rect x="6" y="5" width="7" height="5" rx="1" fill="var(--bg)" />
          <circle cx="9" cy="17" r="4" fill="currentColor" stroke="var(--bg)" strokeWidth="2" />
          <circle cx="21" cy="17" r="4" fill="currentColor" stroke="var(--bg)" strokeWidth="2" />
        </svg>
        Karavan
      </Link>
      <nav>
        <Link href="/ilanlar">İlanlar</Link>
        <Link href="/kamp-alanlari">Kamp alanları</Link>
        <Link href="/asistan">Asistan</Link>
        {me ? (
          <>
            <Link href="/kiralamalarim">Kiralamalar</Link>
            <Link href="/karavanlarim">Karavanlarım</Link>
            <Link href="/favoriler">Favoriler</Link>
            <UnreadLink />
            {me.role === "campsite" && <Link href="/dogrulama">Doğrulama</Link>}
            {me.role === "admin" && <Link href="/yonetim">Yönetim</Link>}
            <Link href="/hesabim">Hesabım</Link>
            <LogoutButton />
          </>
        ) : (
          <>
            <Link href="/giris">Giriş yap</Link>
            <Link href="/kayit" className="button small">
              Üye ol
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
