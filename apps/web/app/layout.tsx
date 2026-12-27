import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Karavan — Sahibinden kiralık karavan", template: "%s — Karavan" },
  description: "Karavanı doğrudan sahibinden kiralayın. Ödemeniz teslime kadar güvende, platform komisyonu yok.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body>
        <Header />
        <main>{children}</main>
        <footer>
          <a href="/uyelik-sozlesmesi">Üyelik sözleşmesi</a>
          <a href="/aydinlatma-metni">Aydınlatma metni</a>
        </footer>
      </body>
    </html>
  );
}
