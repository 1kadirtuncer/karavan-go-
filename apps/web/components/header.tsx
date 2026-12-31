import Link from "next/link";
import { getMe } from "@/lib/session";
import { Logo } from "./logo";
import { LogoutButton } from "./logout-button";
import { UnreadLink } from "./unread-link";

export async function Header() {
  const me = await getMe();
  return (
    <header className="header">
      <Link href="/" className="brand">
        <Logo />
        <span>
          Karavan <span className="go">Go</span>
        </span>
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
