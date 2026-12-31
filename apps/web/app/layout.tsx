import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import "./globals.css";

const sans = Nunito({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Karavan Go — Sahibinden kiralık karavan", template: "%s — Karavan Go" },
  description: "Karavanı doğrudan sahibinden kiralayın. Ödemeniz teslime kadar güvende, platform komisyonu yok.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" className={sans.variable}>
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
