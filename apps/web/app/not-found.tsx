import Link from "next/link";

export default function NotFound() {
  return (
    <div className="narrow">
      <h1>Sayfa bulunamadı</h1>
      <p>
        <Link href="/ilanlar">Karavan ilanlarına dönün</Link>.
      </p>
    </div>
  );
}
